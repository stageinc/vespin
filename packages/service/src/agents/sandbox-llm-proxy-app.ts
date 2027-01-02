import type { DatabaseServices, StoreFailure } from "@repo/database/core/query";
import {
  type Agent,
  readAgentOfConversation,
  readRunnerTokenConversation,
} from "@repo/database/models/agent-store";
import { PROVIDER_KEY_PROVIDER } from "@repo/features/provider-key-wire";
import { type SandboxError, type SandboxRegistry, UP_STATUSES } from "@repo/sandbox";
import { HTTP_METHOD } from "@repo/wire";
import { Duration, Effect, Layer, Option, Redacted } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import type { HostedEnvironment } from "../environment.js";
import { HOSTED_HTTP_STATUS } from "../http/http.js";
import {
  HOSTED_REFUSAL,
  type HostedRefusal,
  hostedNotFoundRoute,
  hostedRefusing,
  hostedStoreOrUnavailable,
} from "../http/http-effect.js";
import { createRateBrake, type RateBrake } from "../http/rate-brake.js";
import { RATE_LIMIT_SCOPE } from "../observability/rejections.js";
import { ANY_METHOD, type WebRoutes } from "../route.js";
import { recordedSandbox } from "./agent-sandbox-open.js";
import { usableAgentKey } from "./coder-host/api-key-launch.js";
import { LaunchRefused } from "./machine/agent-machine.js";
import { runsInCloudSandbox } from "./machine/in-sandbox.js";
import { boxGitCredentialKey } from "./sandbox-git-credential-token.js";
import { responseHeadersOf } from "./sandbox-git-proxy-app.js";
import {
  LLM_PROXY_PATH,
  type LlmProxyClaims,
  llmProxyClaims,
  type ProxiedProvider,
} from "./sandbox-llm-proxy-token.js";
import { sessionPlacedSandbox } from "./sandbox-placement.js";
import { presentedBearer } from "./workspace-mcp/bearer.js";

const LLM_PROXY_BRAKE = {
  scope: RATE_LIMIT_SCOPE.LLM_PROXY,
  windowMs: Duration.toMillis(Duration.minutes(10)),
  maxRequestsPerWindow: 3000,
  maxTrackedUsers: 10_000,
} as const;

interface Upstream {
  readonly origin: string;
  readonly infers: RegExp;
  readonly credential: (key: string) => readonly [name: string, value: string];
}

const UPSTREAMS: Record<ProxiedProvider, Upstream> = {
  [PROVIDER_KEY_PROVIDER.ANTHROPIC]: {
    origin: "https://api.anthropic.com",
    infers: /^\/v1\/messages(?:\/count_tokens)?$/u,
    credential: (key) => ["x-api-key", key],
  },
  [PROVIDER_KEY_PROVIDER.OPENAI]: {
    origin: "https://api.openai.com",
    infers: /^\/v1\/(?:responses(?:\/compact)?|chat\/completions)$/u,
    credential: (key) => ["authorization", `Bearer ${key}`],
  },
  [PROVIDER_KEY_PROVIDER.GOOGLE]: {
    origin: "https://generativelanguage.googleapis.com",
    infers: /^\/v1beta\/models\/[\w.-]+:(?:streamGenerateContent|generateContent|countTokens)$/u,
    credential: (key) => ["x-goog-api-key", key],
  },
};

const DROPPED_REQUEST_HEADERS: ReadonlySet<string> = new Set([
  "authorization",
  "x-api-key",
  "x-goog-api-key",
  "cookie",
  "host",
  "content-length",
  "accept-encoding",
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "expect",
  "forwarded",
  "x-real-ip",
]);

const DROPPED_REQUEST_PREFIXES = ["x-vercel-", "x-forwarded-"] as const;

const KEY_REFUSED_UNQUOTED = {
  type: "error",
  error: {
    type: "authentication_error",
    code: "invalid_api_key",
    message: "The provider refused the API key.",
  },
} as const;

export interface LlmProxySeams {
  readonly upstream?: typeof fetch;
}

function presentedToken(request: Request): string | undefined {
  return (
    request.headers.get("x-api-key") ??
    request.headers.get("x-goog-api-key") ??
    presentedBearer(request)
  );
}

function upstreamHeaders(request: Request, credential: readonly [string, string]): Headers {
  const named = (request.headers.get("connection") ?? "")
    .split(",")
    .map((name) => name.trim().toLowerCase());

  const headers = new Headers();

  for (const [name, value] of request.headers) {
    if (
      !DROPPED_REQUEST_HEADERS.has(name) &&
      !named.includes(name) &&
      !DROPPED_REQUEST_PREFIXES.some((prefix) => name.startsWith(prefix))
    ) {
      headers.set(name, value);
    }
  }

  headers.set("accept-encoding", "identity");
  headers.set(...credential);

  return headers;
}

const launchedAgent = Effect.fnUntraced(function* (
  claims: LlmProxyClaims,
): Effect.fn.Return<
  Option.Option<Agent>,
  SandboxError | StoreFailure,
  DatabaseServices | SandboxRegistry
> {
  const launched = yield* readRunnerTokenConversation(claims.runnerTokenHash);

  if (Option.isNone(launched)) return Option.none();
  const { userId, conversationId } = launched.value;
  const agent = yield* readAgentOfConversation(userId, conversationId);

  if (Option.isNone(agent) || agent.value.archivedAt !== null) return Option.none();

  if (!runsInCloudSandbox(agent.value)) return agent;
  const recorded = yield* recordedSandbox(claims.session);

  if (recorded === undefined || recorded.agentId !== agent.value.id) return Option.none();
  const standing = yield* (yield* sessionPlacedSandbox(claims.session)).get(recorded.name);

  return standing !== undefined && UP_STATUSES.has(standing.status) ? agent : Option.none();
});

const providerKey = (agent: Agent, { provider, keyId }: LlmProxyClaims) =>
  Effect.gen(function* () {
    const own = yield* hostedStoreOrUnavailable(
      usableAgentKey(agent.userId, agent, provider, keyId).pipe(
        Effect.catchTag("LaunchRefused", (refused) => Effect.succeed(refused)),
      ),
    );

    const movedToGateway = !(own instanceof LaunchRefused) && own.baseUrl !== undefined;

    return own instanceof LaunchRefused || movedToGateway
      ? yield* Effect.fail(HOSTED_REFUSAL.INVALID_TOKEN)
      : own.key;
  });

const llmProxyEndpoint = /* @__PURE__ */ Effect.fn("web/llmProxyEndpoint")(function* (
  brake: RateBrake,
  upstream: typeof fetch,
): Effect.fn.Return<
  HttpServerResponse.HttpServerResponse,
  HostedRefusal,
  HttpServerRequest.HttpServerRequest | DatabaseServices | SandboxRegistry | HostedEnvironment
> {
  const incoming = yield* HttpServerRequest.HttpServerRequest;
  const signing = yield* boxGitCredentialKey;

  if (Option.isNone(signing)) return yield* Effect.fail(HOSTED_REFUSAL.UNAVAILABLE);
  const request = yield* Effect.orDie(HttpServerRequest.toWeb(incoming));
  const token = presentedToken(request);
  const claims = token === undefined ? undefined : llmProxyClaims(signing.value, token);

  if (claims === undefined) return yield* Effect.fail(HOSTED_REFUSAL.INVALID_TOKEN);

  if (!(yield* brake.check(claims.runnerTokenHash))) {
    return yield* Effect.fail(HOSTED_REFUSAL.QUOTA_EXHAUSTED);
  }

  const url = new URL(request.url);
  const prefix = `${LLM_PROXY_PATH}/${claims.provider}`;
  const path = url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) : "";
  const target = UPSTREAMS[claims.provider];

  if (request.method !== HTTP_METHOD.POST || !target.infers.test(path)) {
    return yield* Effect.fail(HOSTED_REFUSAL.NOT_PERMITTED);
  }

  const agent = yield* launchedAgent(claims).pipe(
    Effect.tapError((failure) =>
      Effect.logWarning(`a launch's LLM proxy ask was not read: ${failure._tag}`),
    ),
    Effect.mapError(() => HOSTED_REFUSAL.UNAVAILABLE),
  );

  if (Option.isNone(agent)) return yield* Effect.fail(HOSTED_REFUSAL.INVALID_TOKEN);
  const key = yield* providerKey(agent.value, claims);

  const init: RequestInit & { readonly duplex: "half" } = {
    method: request.method,
    headers: upstreamHeaders(request, target.credential(Redacted.value(key))),
    body: request.body,
    duplex: "half",
    redirect: "manual",
  };

  const answered = yield* Effect.tryPromise({
    try: (signal) => upstream(`${target.origin}${path}${url.search}`, { ...init, signal }),
    catch: () => HOSTED_REFUSAL.UPSTREAM_ERROR,
  }).pipe(Effect.tapError(() => Effect.logWarning("an LLM proxy upstream request failed")));

  if (answered.status >= 300 && answered.status < 400) {
    void answered.body?.cancel();

    return yield* Effect.fail(HOSTED_REFUSAL.UPSTREAM_ERROR);
  }

  if (answered.status === HOSTED_HTTP_STATUS.UNAUTHORIZED) {
    void answered.body?.cancel();

    return HttpServerResponse.fromWeb(
      Response.json(KEY_REFUSED_UNQUOTED, { status: answered.status }),
    );
  }

  return HttpServerResponse.fromWeb(
    new Response(answered.body, { status: answered.status, headers: responseHeadersOf(answered) }),
  );
});

export function llmProxyApp(
  seams: LlmProxySeams = {},
): WebRoutes<DatabaseServices | SandboxRegistry | HostedEnvironment> {
  const endpoint = llmProxyEndpoint(
    createRateBrake(LLM_PROXY_BRAKE),
    seams.upstream ?? globalThis.fetch,
  );

  return Layer.mergeAll(
    HttpRouter.add(ANY_METHOD, `${LLM_PROXY_PATH}/*`, hostedRefusing(endpoint)),
    hostedNotFoundRoute,
  );
}

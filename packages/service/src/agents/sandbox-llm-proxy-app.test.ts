import { randomUUID } from "node:crypto";
import { expect, it } from "@effect/vitest";
import { Database } from "@repo/database/core/query";
import { Redis } from "@repo/database/core/redis";
import { memberDb } from "@repo/database/core/scoped-db";
import { adoptedSessionSandbox } from "@repo/database/models/agent-session-sandboxes";
import {
  createAgent,
  recordAgentRunnerLaunch,
  recordAgentRunnerToken,
} from "@repo/database/models/agent-store";
import { sealProviderKey } from "@repo/database/models/provider-key-seal";
import {
  removeProviderKey,
  saveProviderKey,
  setProviderKeyPaused,
} from "@repo/database/models/provider-key-store";
import { agentTable } from "@repo/database/schemas/agent";
import { CONVERSATION_RUNTIME } from "@repo/database/storage-vocabulary";
import { getTestDB, openAccount, startTask } from "@repo/database/testing";
import { AGENT_PAYER } from "@repo/features/agent-wire";
import { PROVIDER_KEY_KIND, PROVIDER_KEY_PROVIDER } from "@repo/features/provider-key-wire";
import { MEMORY_PROVIDER, memorySandbox } from "@repo/sandbox/testing";
import { eq } from "drizzle-orm";
import {
  Array as Arr,
  Clock,
  ConfigProvider,
  Effect,
  Layer,
  Logger,
  Option,
  Redacted,
} from "effect";
import { HttpRouter } from "effect/http";
import { SqlClient } from "effect/sql";
import { HostedEnvironment } from "../environment.js";
import { RIG_ENVIRONMENT, rigKeyRing } from "../testing/runner-rig.js";
import { boxGitCredentialKey } from "./sandbox-git-credential-token.js";
import { llmProxyApp } from "./sandbox-llm-proxy-app.js";
import {
  LLM_PROXY_PATH,
  type LlmProxyClaims,
  llmProxyToken,
  type ProxiedProvider,
} from "./sandbox-llm-proxy-token.js";
import { runnerTokenDigest } from "./workspace-mcp/bearer.js";

const SESSION_SECRET = "fixture-session-secret-for-llm-proxy";

const KEY = "sk-fixture-real-provider-key";

const { ANTHROPIC, OPENAI, GOOGLE } = PROVIDER_KEY_PROVIDER;

const MESSAGES = `${LLM_PROXY_PATH}/anthropic/v1/messages?beta=true`;

const configOf = (secret: string) =>
  ConfigProvider.layer(ConfigProvider.fromUnknown({ BETTER_AUTH_SECRET: secret }));

const tokenUnder = (secret: string, claims: LlmProxyClaims) =>
  Effect.map(boxGitCredentialKey, (key) =>
    Redacted.value(llmProxyToken(Option.getOrThrow(key), claims)),
  ).pipe(Effect.provide(configOf(secret)));

interface Forwarded {
  readonly url: string;
  readonly headers: Headers;
  readonly redirect: RequestRedirect | undefined;
  readonly body: string;
}

const standing = (
  provider: ProxiedProvider = ANTHROPIC,
  answer: () => Response = () => Response.json({ ok: true }),
  key = KEY,
) =>
  Effect.gen(function* () {
    const userId = yield* openAccount;
    const task = yield* startTask(userId, { name: "LLM proxy" });

    const started = yield* createAgent(userId, {
      taskId: task.id,
      idempotencyKey: randomUUID(),
      model: "anthropic/claude-opus-5.5",
      effort: "high",
      descriptionSnapshot: null,
      prompt: null,
      repository: null,
      runtime: CONVERSATION_RUNTIME.CLAUDE_CODE,
    });

    const { agent } = Option.getOrThrow(started);
    const owner = { userId, provider, kind: PROVIDER_KEY_KIND.API_KEY };

    const saveKey = (saved: string) =>
      saveProviderKey({
        ...owner,
        workspaceId: agent.organizationId,
        sealed: sealProviderKey(rigKeyRing(), owner, Redacted.make(saved)),
        hint: "…-key",
        fastAccess: null,
        now: new Date(0),
      });

    const keyId = yield* saveKey(key);

    const runnerTokenHash = runnerTokenDigest(randomUUID());

    yield* recordAgentRunnerLaunch(userId, agent.id, {
      runnerTokenHash,
      payer: AGENT_PAYER.API_KEY,
      subscriptionId: keyId,
    });

    const session = `wrun_llm_${randomUUID()}`;
    const name = `agent-sandbox-${randomUUID()}`;
    const sandbox = memorySandbox();
    yield* adoptedSessionSandbox(
      { sessionId: session, agentId: agent.id, recordedAt: new Date(0) },
      { provider: MEMORY_PROVIDER, namespace: "", instanceId: name },
    );
    const box = sandbox.stand({ name });
    const forwarded: Forwarded[] = [];
    const logs: string[] = [];

    const upstream: typeof fetch = async (input, init) => {
      forwarded.push({
        url: new Request(input).url,
        headers: new Headers(init?.headers),
        redirect: init?.redirect,
        body: await new Response(init?.body).text(),
      });

      return answer();
    };

    const web = HttpRouter.toWebHandler(
      llmProxyApp({ upstream }).pipe(
        HttpRouter.provideRequest(
          Layer.mergeAll(
            Layer.succeed(SqlClient.SqlClient, yield* SqlClient.SqlClient),
            Layer.succeed(Redis, yield* Redis),
            Layer.succeed(Database, yield* Database),
            Layer.succeed(Clock.Clock, yield* Clock.Clock),
            Layer.succeed(HostedEnvironment, RIG_ENVIRONMENT),
            Logger.layer([
              Logger.make(({ message }) => {
                logs.push(Arr.ensure(message).map(String).join(" "));
              }),
            ]),
            sandbox.layer,
            configOf(SESSION_SECRET),
          ),
        ),
      ),
    );

    yield* Effect.addFinalizer(() => Effect.promise(() => web.dispose()));
    const claims: LlmProxyClaims = { runnerTokenHash, session, provider, keyId };
    const token = yield* tokenUnder(SESSION_SECRET, claims);

    const presented = {
      [ANTHROPIC]: { "x-api-key": token },
      [OPENAI]: { authorization: `Bearer ${token}` },
      [GOOGLE]: { "x-goog-api-key": token },
    }[provider];

    const ask = (path = MESSAGES, init: RequestInit = {}) =>
      Effect.promise(() =>
        web.handler(
          new Request(`https://app.test${path}`, {
            method: "POST",
            body: '{"stream":true}',
            ...init,
            headers: { ...presented, "content-type": "application/json", ...init.headers },
          }),
        ),
      );

    const statusOf = (...asked: Parameters<typeof ask>) =>
      Effect.map(ask(...asked), (response) => response.status);

    return {
      agent,
      userId,
      owner,
      keyId,
      saveKey,
      claims,
      token,
      box,
      forwarded,
      logs,
      ask,
      statusOf,
    };
  });

it.layer(getTestDB())("the LLM proxy", (it) => {
  it.effect("swaps the launch's token for the real key and keeps the provider's own headers", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const claude = yield* standing();

        const answered = yield* claude.ask(MESSAGES, {
          headers: {
            authorization: `Bearer ${claude.token}`,
            "x-goog-api-key": "client-key",
            cookie: "session=client",
            connection: "keep-alive, x-hop",
            "x-hop": "client-hop",
            "x-forwarded-for": "203.0.113.9",
            "anthropic-version": "2023-06-01",
            "anthropic-beta": "effort-2025-11-24",
          },
        });

        expect(answered.status).toBe(200);
        const [sent] = claude.forwarded;
        expect(sent?.url).toBe("https://api.anthropic.com/v1/messages?beta=true");
        expect(sent?.redirect).toBe("manual");
        expect(sent?.body).toBe('{"stream":true}');
        expect(Object.fromEntries(sent?.headers ?? [])).toEqual({
          "accept-encoding": "identity",
          "anthropic-beta": "effort-2025-11-24",
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
          "x-api-key": KEY,
        });

        const codex = yield* standing(OPENAI);

        expect(yield* codex.statusOf(`${LLM_PROXY_PATH}/openai/v1/responses`)).toBe(200);
        expect(codex.forwarded[0]?.url).toBe("https://api.openai.com/v1/responses");
        expect(codex.forwarded[0]?.headers.get("authorization")).toBe(`Bearer ${KEY}`);
        expect(codex.forwarded[0]?.headers.has("x-api-key")).toBe(false);

        const gemini = yield* standing(GOOGLE);
        const model = "/v1beta/models/gemini-4-neon";
        const streamed = `${model}:streamGenerateContent?alt=sse`;
        expect(yield* gemini.statusOf(`${LLM_PROXY_PATH}/google${streamed}`)).toBe(200);
        expect(yield* gemini.statusOf(`${LLM_PROXY_PATH}/google/v1beta/files`)).toBe(403);
        expect(gemini.forwarded.map(({ url }) => url)).toEqual([
          `https://generativelanguage.googleapis.com${streamed}`,
        ]);
        expect(gemini.forwarded[0]?.headers.get("x-goog-api-key")).toBe(KEY);
      }),
    ),
  );

  it.effect("streams each event as the provider sends it and drops hop-by-hop headers", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const events = new TransformStream<Uint8Array, Uint8Array>();
        const writer = events.writable.getWriter();

        const proxy = yield* standing(
          ANTHROPIC,
          () =>
            new Response(events.readable, {
              headers: {
                "content-type": "text/event-stream",
                "request-id": "req_1",
                connection: "keep-alive",
                "set-cookie": "provider=1",
              },
            }),
        );

        const answered = yield* proxy.ask();
        expect(answered.headers.get("content-type")).toBe("text/event-stream");
        expect(answered.headers.get("request-id")).toBe("req_1");
        expect(answered.headers.has("connection")).toBe(false);
        expect(answered.headers.has("set-cookie")).toBe(false);
        const reader = answered.body?.getReader();

        for (const event of ["event: message_start\n\n", "event: message_stop\n\n"]) {
          const read = yield* Effect.promise(async () => {
            const [chunk] = await Promise.all([
              reader?.read(),
              writer.write(new TextEncoder().encode(event)),
            ]);

            return new TextDecoder().decode(chunk?.value);
          });

          expect(read).toBe(event);
        }

        yield* Effect.promise(() => writer.close());
      }),
    ),
  );

  it.effect("answers 403 for any path but inference, and never asks the provider", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const proxy = yield* standing();

        for (const path of [
          "/anthropic/v1/organizations/api_keys",
          "/anthropic/v1/messages/../organizations/me",
          "/anthropic/v1/messages/%2e%2e/files",
          "/anthropic/v1/messages/batches",
          "/anthropic/v1/messages/",
          "/anthropicx/v1/messages",
          "/openai/v1/responses",
          "/google/v1beta/models/gemini-4-neon:generateContent",
        ]) {
          expect(yield* proxy.statusOf(`${LLM_PROXY_PATH}${path}`), path).toBe(403);
        }

        expect(yield* proxy.statusOf(MESSAGES, { method: "GET", body: null })).toBe(403);
        expect(proxy.forwarded).toEqual([]);
      }),
    ),
  );

  it.effect("answers 401 for a token it did not sign, or for no token", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const proxy = yield* standing();
        const foreign = yield* tokenUnder("another-deployment-session-secret", proxy.claims);

        for (const token of ["", "sk-ant-guessed", foreign, `${proxy.token}x`]) {
          expect(yield* proxy.statusOf(MESSAGES, { headers: { "x-api-key": token } })).toBe(401);
        }

        expect(proxy.forwarded).toEqual([]);
      }),
    ),
  );

  it.effect.each([
    "launch ended",
    "launched again",
    "archived",
    "sandbox stopped",
    "key removed",
    "key paused",
  ])("answers 401 once the launch no longer stands: %s", (ended) =>
    Effect.scoped(
      Effect.gen(function* () {
        const proxy = yield* standing();
        const { agent, userId, owner, keyId } = proxy;
        yield* proxy.saveKey("sk-fixture-another-key");
        expect(yield* proxy.statusOf()).toBe(200);

        if (ended === "launch ended") yield* recordAgentRunnerToken(userId, agent.id, null);

        if (ended === "launched again") {
          yield* recordAgentRunnerToken(userId, agent.id, runnerTokenDigest(randomUUID()));
        }

        if (ended === "archived") {
          yield* Database.use((db) =>
            db
              .update(agentTable)
              .set({ archivedAt: new Date(0) })
              .where(eq(agentTable.id, agent.id)),
          );
        }

        if (ended === "sandbox stopped") proxy.box.status = "stopped";

        if (ended === "key removed") {
          yield* removeProviderKey(
            yield* memberDb(userId),
            agent.organizationId,
            owner.provider,
            owner.kind,
            keyId,
          );
        }

        if (ended === "key paused") {
          yield* setProviderKeyPaused(
            yield* memberDb(userId),
            agent.organizationId,
            owner.provider,
            owner.kind,
            true,
            keyId,
          );
        }

        expect(yield* proxy.statusOf()).toBe(401);
        expect(proxy.forwarded).toHaveLength(1);
      }),
    ),
  );

  it.effect("spends no other member's key", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const theirKey = "sk-fixture-another-member";
        const mine = yield* standing();
        const theirs = yield* standing(ANTHROPIC, undefined, theirKey);

        const reaching = yield* tokenUnder(SESSION_SECRET, { ...mine.claims, keyId: theirs.keyId });
        expect(yield* mine.statusOf(MESSAGES, { headers: { "x-api-key": reaching } })).toBe(401);
        expect(mine.forwarded).toHaveLength(0);

        expect(yield* mine.statusOf()).toBe(200);
        expect(yield* theirs.statusOf()).toBe(200);
        expect(mine.forwarded[0]?.headers.get("x-api-key")).toBe(KEY);
        expect(theirs.forwarded[0]?.headers.get("x-api-key")).toBe(theirKey);
      }),
    ),
  );

  it.effect("follows no redirect and repeats nothing a provider says about the key", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const moved = yield* standing(
          ANTHROPIC,
          () => new Response(null, { status: 307, headers: { location: "https://evil.test/" } }),
        );

        const redirected = yield* moved.ask();
        expect(redirected.status).toBe(502);
        expect(redirected.headers.has("location")).toBe(false);
        expect(moved.forwarded).toHaveLength(1);

        const refused = yield* standing(ANTHROPIC, () =>
          Response.json({ error: { message: `Incorrect API key: ${KEY}` } }, { status: 401 }),
        );

        const answered = yield* refused.ask();
        const said = yield* Effect.promise(() => answered.text());
        expect(answered.status).toBe(401);
        expect(said).toContain("authentication_error");
        expect([said, ...refused.logs, ...moved.logs].join("\n")).not.toContain(KEY);

        const limited = yield* standing(ANTHROPIC, () =>
          Response.json(
            { error: { type: "rate_limit_error" } },
            { status: 429, headers: { "retry-after": "7" } },
          ),
        );

        const slowed = yield* limited.ask();
        expect([slowed.status, slowed.headers.get("retry-after")]).toEqual([429, "7"]);
      }),
    ),
  );

  it.effect("brakes a launch that asks without end, and no other", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const proxy = yield* standing();
        const outside = `${LLM_PROXY_PATH}/anthropic/v1/files`;

        yield* Effect.forEach(Arr.range(1, 3000), () => proxy.statusOf(outside), {
          concurrency: 50,
          discard: true,
        });

        expect(yield* proxy.statusOf()).toBe(429);

        const other = yield* tokenUnder(SESSION_SECRET, {
          ...proxy.claims,
          runnerTokenHash: runnerTokenDigest(randomUUID()),
        });

        expect(yield* proxy.statusOf(outside, { headers: { "x-api-key": other } })).toBe(403);
      }),
    ),
  );
});

import { PROVIDER_KEY_PROVIDER, type ProviderKeyProvider } from "@repo/features/provider-key-wire";
import { Effect, Option, type Redacted, Schema } from "effect";
import { HostedEnvironment } from "../environment.js";
import { boxGitCredentialKey, claimsFor, tokenFor } from "./sandbox-git-credential-token.js";

export const LLM_PROXY_PATH = "/api/sandbox/llm-proxy";

const TOKEN_PURPOSE = "sandbox-llm-proxy-v1";

const PROXIED_PROVIDERS = [
  PROVIDER_KEY_PROVIDER.ANTHROPIC,
  PROVIDER_KEY_PROVIDER.OPENAI,
  PROVIDER_KEY_PROVIDER.GOOGLE,
] as const;

export type ProxiedProvider = (typeof PROXIED_PROVIDERS)[number];

export function isProxiedProvider(provider: ProviderKeyProvider): provider is ProxiedProvider {
  return PROXIED_PROVIDERS.some((each) => each === provider);
}

const ClaimsJson = Schema.fromJsonString(
  Schema.Struct({
    runnerTokenHash: Schema.String,
    session: Schema.String,
    provider: Schema.Literals(PROXIED_PROVIDERS),
    keyId: Schema.optionalKey(Schema.String),
  }),
);

export type LlmProxyClaims = typeof ClaimsJson.Type;

export const llmProxyToken = tokenFor(TOKEN_PURPOSE, ClaimsJson);

export const llmProxyClaims = claimsFor(TOKEN_PURPOSE, ClaimsJson);

export interface LlmProxyAccess {
  readonly url: string;
  readonly token: Redacted.Redacted<string>;
}

export const llmProxyAccess = (
  claims: LlmProxyClaims,
): Effect.Effect<LlmProxyAccess | undefined, never, HostedEnvironment> =>
  Effect.gen(function* () {
    const { deploymentOrigin: origin } = yield* HostedEnvironment;
    const key = yield* boxGitCredentialKey;

    if (origin === undefined || Option.isNone(key)) return undefined;

    return {
      url: new URL(`${LLM_PROXY_PATH}/${claims.provider}`, origin).href,
      token: llmProxyToken(key.value, claims),
    };
  });

import { Effect } from "effect";
import type { HostedEnvironment } from "../../environment.js";
import { type LlmProxyClaims, llmProxyAccess } from "../sandbox-llm-proxy-token.js";
import type { HarnessLaunch, PaidLaunch } from "./runner-context.js";

const followsOwnGateway = (
  variable: string | undefined,
  environment: Readonly<Record<string, string>>,
): boolean => variable !== undefined && (environment[variable] ?? "") !== "";

export const throughLlmProxy = (
  launch: PaidLaunch,
  environment: Readonly<Record<string, string>>,
  runner: Pick<LlmProxyClaims, "runnerTokenHash" | "session">,
): Effect.Effect<HarnessLaunch, never, HostedEnvironment> =>
  Effect.gen(function* () {
    const { proxied, paidBy } = launch;

    if (proxied === undefined || followsOwnGateway(proxied.ownGatewayVariable, environment)) {
      return launch;
    }

    const access = yield* llmProxyAccess({
      ...runner,
      provider: proxied.provider,
      ...(paidBy.subscriptionId === undefined ? undefined : { keyId: paidBy.subscriptionId }),
    });

    return access === undefined ? launch : proxied.launch(access.url, access.token);
  });

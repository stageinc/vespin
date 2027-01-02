import type { ProviderKeyPausedParams } from "@repo/features/agent-view";
import { PROVIDER_KEY_KIND, type ProviderKeysAnswer } from "@repo/features/provider-key-wire";
import { SETUP_RESULT, type SetupResult } from "@repo/features/tool-call-model";
import { PLAN_USE, SETTINGS_SEARCH_ROW } from "@repo/settings/settings-anchors";

export function planUseUndo(
  result: SetupResult,
  held: Pick<ProviderKeysAnswer, "keys" | "subscriptions"> | undefined,
): Omit<ProviderKeyPausedParams, "workspaceId"> | undefined {
  if (result.kind !== SETUP_RESULT.DONE || result.key !== SETTINGS_SEARCH_ROW.PLAN_USAGE) {
    return undefined;
  }

  const { subject, change } = result;

  if (subject === undefined || held === undefined) return undefined;
  const plan = held.subscriptions?.find((one) => one.id === subject);
  const row = plan ?? held.keys.find((one) => one.id === subject);
  const paused = change.from === PLAN_USE.PAUSED;

  if (row === undefined || (row.paused === true) === paused) return undefined;

  return {
    provider: row.provider,
    kind: plan?.kind ?? PROVIDER_KEY_KIND.API_KEY,
    subscriptionId: subject,
    paused,
  };
}

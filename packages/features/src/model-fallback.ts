import { MODEL_FALLBACK_REASON, type ModelFallbackReason } from "./agent-wire.js";
import type { SearchableModel } from "./model-search.js";

export const MODEL_RUNNING_WORD = "Running";

const FALLBACK_WORDS: Record<ModelFallbackReason, (chosen: string, active: string) => string> = {
  [MODEL_FALLBACK_REASON.MODEL_NOT_IN_PLAN]: (chosen, active) =>
    `${chosen} isn't in the plan. Running on ${active}.`,
};

export function modelFallbackWords(
  reason: ModelFallbackReason,
  { chosen, active }: { readonly chosen: string; readonly active: string },
): string {
  return FALLBACK_WORDS[reason](chosen, active);
}

const CHOSEN_ROW_WORDS: Record<ModelFallbackReason, (active: string, ownPlan: boolean) => string> =
  {
    [MODEL_FALLBACK_REASON.MODEL_NOT_IN_PLAN]: (active, ownPlan) =>
      `Not in ${ownPlan ? "your" : "the"} plan. Running on ${active} for now.`,
  };

export function modelFallbackNote(
  reason: ModelFallbackReason,
  active: string,
  ownPlan: boolean,
): string {
  return CHOSEN_ROW_WORDS[reason](active, ownPlan);
}

export function withSavedModel<Row extends SearchableModel>(
  rows: readonly Row[],
  saved: Row | undefined,
): readonly Row[] {
  if (saved === undefined || rows.some(({ id }) => id === saved.id)) return rows;
  const sameProvider = rows.findIndex(({ provider }) => provider === saved.provider);
  const at = Math.max(sameProvider, 0);

  return [...rows.slice(0, at), saved, ...rows.slice(at)];
}

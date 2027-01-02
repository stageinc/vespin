import { expect, it } from "vitest";
import { MODEL_FALLBACK_REASON } from "./agent-wire.js";
import { modelFallbackNote, modelFallbackWords, withSavedModel } from "./model-fallback.js";
import { MODEL_PROVIDER, type ModelProvider } from "./models-wire.js";

it("names the model left out and the one running", () => {
  expect(
    modelFallbackWords(MODEL_FALLBACK_REASON.MODEL_NOT_IN_PLAN, {
      chosen: "Gemini 4 Neon",
      active: "Gemini 4 Hydrogen",
    }),
  ).toBe("Gemini 4 Neon isn't in the plan. Running on Gemini 4 Hydrogen.");
});

it.each([
  { ownPlan: true, note: "Not in your plan. Running on Gemini 4 Hydrogen for now." },
  { ownPlan: false, note: "Not in the plan. Running on Gemini 4 Hydrogen for now." },
])("notes the fallback under the chosen model, own plan $ownPlan", ({ ownPlan, note }) => {
  expect(
    modelFallbackNote(MODEL_FALLBACK_REASON.MODEL_NOT_IN_PLAN, "Gemini 4 Hydrogen", ownPlan),
  ).toBe(note);
});

it("heads its provider's models with a saved model the service left out", () => {
  const row = (id: string, provider: ModelProvider) => ({ id, label: id, provider });
  const opus = row("opus", MODEL_PROVIDER.ANTHROPIC);
  const hydrogen = row("hydrogen", MODEL_PROVIDER.GOOGLE);
  const neon = row("neon", MODEL_PROVIDER.GOOGLE);

  expect(withSavedModel([opus, hydrogen], neon)).toEqual([opus, neon, hydrogen]);
  expect(withSavedModel([opus], neon)).toEqual([neon, opus]);
  expect(withSavedModel([opus, hydrogen, neon], neon)).toEqual([opus, hydrogen, neon]);
});

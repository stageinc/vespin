import {
  PROVIDER_KEY_KIND,
  PROVIDER_KEY_PROVIDER,
  PROVIDER_KEY_STATUS,
} from "@repo/features/provider-key-wire";
import { SETUP_RESULT } from "@repo/features/tool-call-model";
import { PLAN_USE, SETTINGS_SEARCH_ROW } from "@repo/settings/settings-anchors";
import { describe, expect, it } from "vitest";
import { planUseUndo } from "./plan-use-undo.js";

const ROW = { hint: "…4d1a", addedAt: 1, statusAt: 1, status: PROVIDER_KEY_STATUS.VERIFIED };

const HELD = {
  keys: [{ ...ROW, provider: PROVIDER_KEY_PROVIDER.OPENAI, id: "key", paused: true }],
  subscriptions: [
    {
      ...ROW,
      provider: PROVIDER_KEY_PROVIDER.ANTHROPIC,
      kind: PROVIDER_KEY_KIND.CLAUDE_SETUP_TOKEN,
      id: "plan",
      position: 0,
    },
  ],
};

const PAUSED = { from: PLAN_USE.ACTIVE, to: PLAN_USE.PAUSED };

const RESUMED = { from: PLAN_USE.PAUSED, to: PLAN_USE.ACTIVE };

function done(subject: string, change: typeof PAUSED | typeof RESUMED) {
  return {
    kind: SETUP_RESULT.DONE,
    key: SETTINGS_SEARCH_ROW.PLAN_USAGE,
    title: "Work plan",
    subject,
    change,
  };
}

describe("planUseUndo", () => {
  it("resumes the API key a manager paused, and pauses the plan it resumed", () => {
    expect(planUseUndo(done("key", PAUSED), HELD)).toEqual({
      provider: PROVIDER_KEY_PROVIDER.OPENAI,
      kind: PROVIDER_KEY_KIND.API_KEY,
      subscriptionId: "key",
      paused: false,
    });
    expect(planUseUndo(done("plan", RESUMED), HELD)).toEqual({
      provider: PROVIDER_KEY_PROVIDER.ANTHROPIC,
      kind: PROVIDER_KEY_KIND.CLAUDE_SETUP_TOKEN,
      subscriptionId: "plan",
      paused: true,
    });
  });

  it("offers nothing once the change is undone, or for a credential the reader does not hold", () => {
    expect(planUseUndo(done("plan", PAUSED), HELD)).toBeUndefined();
    expect(planUseUndo(done("key", RESUMED), HELD)).toBeUndefined();
    expect(planUseUndo(done("theirs", PAUSED), HELD)).toBeUndefined();
    expect(planUseUndo(done("key", PAUSED), undefined)).toBeUndefined();
  });
});

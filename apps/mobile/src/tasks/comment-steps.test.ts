import {
  DESCRIPTION_COMMENT_SCOPE,
  DESCRIPTION_COMMENT_STATUS,
  type DescriptionCommentThread,
} from "@repo/features/description-comment-wire";
import { expect, it } from "vitest";
import { commentSteps } from "./comment-steps.js";

const { OPEN, RESOLVED } = DESCRIPTION_COMMENT_STATUS;

function thread(
  id: string,
  from: number | undefined,
  status: DescriptionCommentThread["status"] = OPEN,
): DescriptionCommentThread {
  return {
    id,
    scope: DESCRIPTION_COMMENT_SCOPE.BLOCK,
    quote: "Goal",
    ...(from === undefined ? undefined : { anchor: { from, to: from + 4 } }),
    section: "",
    status,
    entries: [],
    createdAt: 1,
    updatedAt: 1,
    revision: 1,
  };
}

const THREADS = [
  thread("gone-first", undefined),
  thread("last", 90),
  thread("resolved", 40, RESOLVED),
  thread("gone-second", undefined),
  thread("first", 0),
];

it("steps through open threads in document order, those with no place last", () => {
  expect(commentSteps(THREADS, "first")).toEqual({ previous: undefined, next: "last" });
  expect(commentSteps(THREADS, "last")).toEqual({ previous: "first", next: "gone-first" });
  expect(commentSteps(THREADS, "gone-first")).toEqual({ previous: "last", next: "gone-second" });
  expect(commentSteps(THREADS, "gone-second")).toEqual({ previous: "gone-first", next: undefined });
});

it("steps from a resolved thread to the open ones around it", () => {
  expect(commentSteps(THREADS, "resolved")).toEqual({ previous: "first", next: "last" });
});

it("offers no steps where there is no other thread, or the shown one is not held", () => {
  expect(commentSteps([thread("only", 0)], "only")).toBeUndefined();
  expect(commentSteps(THREADS, "missing")).toBeUndefined();
});

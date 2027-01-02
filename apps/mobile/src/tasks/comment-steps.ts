import {
  DESCRIPTION_COMMENT_STATUS,
  type DescriptionCommentThread,
} from "@repo/features/description-comment-wire";
import { Order } from "effect";

const DOCUMENT_ORDER = Order.mapInput(
  Order.Number,
  (thread: DescriptionCommentThread) => thread.anchor?.from ?? Number.POSITIVE_INFINITY,
);

export interface CommentSteps {
  readonly previous: string | undefined;
  readonly next: string | undefined;
}

export function commentSteps(
  threads: readonly DescriptionCommentThread[],
  shownId: string,
): CommentSteps | undefined {
  const stepped = threads
    .filter(({ id, status }) => status === DESCRIPTION_COMMENT_STATUS.OPEN || id === shownId)
    .sort(DOCUMENT_ORDER);

  const at = stepped.findIndex(({ id }) => id === shownId);

  if (at === -1 || stepped.length < 2) return undefined;

  return { previous: stepped[at - 1]?.id, next: stepped[at + 1]?.id };
}

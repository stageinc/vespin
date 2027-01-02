import { INBOX_NOT_READ } from "@repo/features/inbox-list-model";
import { readFailedWords } from "@repo/features/words";
import { HELD_STANDING } from "@repo/host/held-read";
import { BUTTON_LOOK, EmptyState, GLYPH, TRY_AGAIN_WORDS } from "@repo/ui-native";
import type { ReactNode } from "react";
import type { InboxFeedRead } from "../inbox/use-inbox-feed.js";

export function FeedNotRead({
  title,
  onRetry,
}: {
  readonly title: string;
  readonly onRetry: () => void;
}) {
  return (
    <EmptyState
      title={title}
      symbol={GLYPH.FAILED}
      readFailed
      action={{ label: TRY_AGAIN_WORDS, onPress: onRetry, look: BUTTON_LOOK.BORDERED }}
    />
  );
}

const THREADS_NOT_READ = readFailedWords("your Manager threads");

export function inboxNotRead({ standing, retry, retryThreads }: InboxFeedRead): ReactNode {
  if (standing === HELD_STANDING.NEVER_FAILED) {
    return <FeedNotRead title={INBOX_NOT_READ} onRetry={retry} />;
  }

  if (retryThreads === undefined) return undefined;

  return <FeedNotRead title={THREADS_NOT_READ} onRetry={retryThreads} />;
}

import {
  DECK_DONE,
  type DeckCard,
  deckCardAsk,
  deckDone,
  deckRead,
} from "@repo/features/inbox-deck-model";
import type { InboxRow } from "@repo/features/inbox-digest";
import { FEED_ENTRY } from "@repo/features/inbox-feed-model";
import { INBOX_READ_MARK, type InboxAnyHolder } from "@repo/features/inbox-list-model";
import { INBOX_STATUS } from "@repo/features/inbox-wire";
import { READ_MARK } from "@repo/features/read-mark";
import { ACT_KIND } from "@repo/host/acts";
import { GLYPH, ROW_ACTION_TONE, type RowSwipe } from "@repo/ui-native";
import { LATER_SUBJECT } from "@repo/wire/later";
import { type ReactNode, useCallback } from "react";
import { useHostActs } from "../host/host-provider.js";
import { useLater } from "../later/use-later.js";
import { useWrite, WRITE_SUBJECT } from "../use-write.js";
import { useInboxActs } from "./use-inbox.js";

export type MailCard = DeckCard<InboxAnyHolder, InboxRow>;

const MAIL_WORDS = {
  DISMISS: "Dismiss",
  MARK_REFUSED: "The thread wasn't marked.",
} as const;

type MarkThread = Parameters<ReturnType<typeof useHostActs>[typeof ACT_KIND.AGENTS_MARK_READ]>[0];

function useMarkThread(): (marked: MarkThread & { readonly thread: string }) => void {
  const acts = useHostActs();
  const write = useWrite();

  return useCallback(
    (marked) =>
      void write(() => acts[ACT_KIND.AGENTS_MARK_READ](marked), {
        refused: (answer) => ("failure" in answer ? MAIL_WORDS.MARK_REFUSED : undefined),
        retry: true,
        subject: { kind: WRITE_SUBJECT.THREAD_READ, id: marked.thread },
      }),
    [acts, write],
  );
}

export interface MailSwipes {
  readonly leading: readonly RowSwipe[];
  readonly trailing: readonly RowSwipe[];
}

interface MailActs {
  readonly swipesOf: (card: MailCard) => MailSwipes;
  readonly sheet: ReactNode;
}

export function useMailActs(letGo: (key: string) => void): MailActs {
  const acts = useInboxActs();
  const later = useLater();
  const markThread = useMarkThread();

  const markRead = (card: MailCard) => {
    const { items, thread } = deckRead(card);

    acts.readEach(items);

    if (thread !== undefined)
      markThread({ agentId: thread.agentId, readMark: READ_MARK.READ, thread: thread.rootId });
  };

  const markUnread = (card: MailCard) => {
    if (card.kind === FEED_ENTRY.TASK_THREAD) {
      acts.mark(card.item, true);

      return;
    }

    const { agentId, rootId, root, replies } = card.thread;
    const latest = replies.at(-1) ?? root;

    markThread({
      agentId,
      readMark: READ_MARK.UNREAD,
      thread: rootId,
      unreadFrom: { messageId: latest.id, sentAt: latest.createdAt },
    });
  };

  const laterOf = (card: MailCard): readonly RowSwipe[] => {
    const onLater = () => letGo(card.key);

    if (card.kind === FEED_ENTRY.TASK_THREAD) return [later.threadMenu(card.item, onLater)];

    const ask =
      card.asks.findLast(({ item }) => item.status === INBOX_STATUS.OPEN) ?? card.asks.at(-1);

    if (ask !== undefined) return [later.threadMenu(ask.item, onLater)];
    const { agentId, root } = card.thread;

    return later.messageGroup({ kind: LATER_SUBJECT.MESSAGE, agentId, chatId: root.id }, onLater);
  };

  const dismissOf = (card: MailCard): readonly RowSwipe[] => {
    const done = deckDone(card);

    if (deckCardAsk(card) === undefined || done.kind !== DECK_DONE.RESOLVE) return [];

    return [
      {
        label: MAIL_WORDS.DISMISS,
        symbol: GLYPH.RESOLVED,
        tone: ROW_ACTION_TONE.DONE,
        onPress: () => {
          letGo(card.key);
          const [only, ...rest] = done.items;

          if (only !== undefined && rest.length === 0) acts.resolve(only);
          else acts.resolveMany(done.items);
        },
      },
    ];
  };

  return {
    swipesOf: (card) => ({
      leading: [
        {
          label: card.unread ? INBOX_READ_MARK.READ : INBOX_READ_MARK.UNREAD,
          symbol: card.unread ? GLYPH.MARK_READ : GLYPH.MARK_UNREAD,
          tone: ROW_ACTION_TONE.READ,
          onPress: () => (card.unread ? markRead(card) : markUnread(card)),
        },
      ],
      trailing: [...dismissOf(card), ...laterOf(card)],
    }),
    sheet: later.sheet,
  };
}

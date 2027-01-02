import { CATCH_UP_WORDS } from "@repo/features/catch-up-model";
import { markersAsNames } from "@repo/features/file-marker";
import {
  cardPutOff,
  DECK_START,
  deckView,
  EMPTY_INBOX_DECK,
  recentDeckCards,
} from "@repo/features/inbox-deck-model";
import { FEED_ENTRY, feedEntryStoredTitle, feedEntryTitle } from "@repo/features/inbox-feed-model";
import { INBOX_FEED_EMPTY, READING_INBOX } from "@repo/features/inbox-list-model";
import {
  MAIL_START,
  type MailHold,
  type MailPick,
  mailHeld,
  mailHoldOf,
  mailListed,
  mailPreview,
} from "@repo/features/inbox-mail-model";
import { INBOX_STATUS } from "@repo/features/inbox-wire";
import { IOS_CATCH_UP_ROUTE, iosChatThreadRoute } from "@repo/features/ios-app-links";
import { CHAT_ASK_FOCUS } from "@repo/features/ios-chat-ask-route";
import { providerOf } from "@repo/features/model-label";
import { namedPlainLinks } from "@repo/features/place-chip-model";
import { plainWords } from "@repo/features/plain-words";
import { selectAccountId } from "@repo/host/app-state-reads";
import { INBOX_VIEW, INBOX_VIEW_WORDS } from "@repo/settings/inbox-view";
import {
  EmptyState,
  FabricListSection,
  FabricRowForEach,
  FabricRowList,
  FacesAtRest,
  FailedReadRow,
  GLYPH,
  LIST_LOOK,
  MailRow,
  Screen,
  TRY_AGAIN_WORDS,
  useMinute,
} from "@repo/ui-native";

import { Stack, useRouter } from "expo-router";
import { type ReactElement, useMemo, useState } from "react";
import { useManagerNames } from "../agents/use-manager-names.js";
import { useAppState } from "../host/use-app-state.js";
import { useTitleLinkNames } from "../inbox/preview-link-names.js";
import { handThreadOrder } from "../inbox/thread-steps.js";
import { useChatAskRoute } from "../inbox/use-held-route.js";
import { useInboxActs } from "../inbox/use-inbox.js";
import { useInboxNeedsYou } from "../inbox/use-inbox-feed.js";
import { type MailCard, type MailSwipes, useMailActs } from "../inbox/use-mail-acts.js";
import { usePushTargetReady } from "../screen-open.js";
import { useOnOwnTab } from "../tab-route.js";
import { useAgentRow } from "../tasks/task-windows.js";
import { useTasksWorkspace } from "../tasks/tasks-workspace.js";
import { inboxNotRead, inboxReadFailure } from "./feed-not-read.js";
import { inboxThreadFromList } from "./inbox-screens.js";

const MAIL_BAR = {
  title: INBOX_VIEW_WORDS[INBOX_VIEW.MAIL],
  headerBackVisible: true,
  headerLargeTitleEnabled: false,
  fullScreenGestureEnabled: true,
} as const;

function cardKey(card: MailCard): string {
  return card.key;
}

function MailCardRow({
  card,
  readerId,
  swipes,
}: {
  readonly card: MailCard;
  readonly readerId: string | undefined;
  readonly swipes: MailSwipes;
}) {
  const managerNames = useManagerNames();
  const threaded = card.kind === FEED_ENTRY.MANAGER_THREAD ? card.thread : undefined;
  const agentId = card.kind === FEED_ENTRY.MANAGER_THREAD ? card.thread.agentId : card.item.agentId;
  const agent = useAgentRow(agentId);

  const unlisted =
    card.kind === FEED_ENTRY.MANAGER_THREAD
      ? (card.thread.managerTitle ?? card.thread.root.authorName)
      : managerNames.holderNameOf(card.holder);

  const { writer, markdown } = mailPreview(card, readerId);
  const links = useTitleLinkNames(`${feedEntryStoredTitle(card) ?? ""} ${markdown}`);
  const said = plainWords(markersAsNames(markdown));
  const words = links === undefined ? said : namedPlainLinks(said, links);

  return (
    <MailRow
      id={card.key}
      sender={agent === undefined ? unlisted : managerNames.nameOf(agent)}
      harness={agent === undefined ? undefined : providerOf(agent.model)}
      face={threaded?.managerFace ?? agent?.face}
      title={feedEntryTitle(card, links)}
      words={writer === undefined ? words : `${writer}: ${words}`}
      unread={card.unread}
      needsYou={card.need !== undefined}
      at={card.activityAt}
      leadingActions={swipes.leading}
      trailingActions={swipes.trailing}
    />
  );
}

function useMailList(cards: readonly MailCard[]) {
  const now = useMinute();
  const [deck, setDeck] = useState(EMPTY_INBOX_DECK);
  const [pick, setPick] = useState<MailPick>(MAIL_START);
  const [hold, setHold] = useState<MailHold | undefined>(undefined);
  const view = deckView(deck, cards, DECK_START, now);

  if (view.deck !== deck) setDeck(view.deck);

  const listed = mailListed(cards, view);
  const nextHold = mailHoldOf(hold, listed, cards, pick);

  if (nextHold !== hold) setHold(nextHold);

  return {
    listed: mailHeld(listed, cards, nextHold, (card) => cardPutOff(card, now)),
    pick: (key: string) => setPick({ key }),
    letGo: (key: string) => setPick((was) => (was.key === key ? MAIL_START : was)),
  };
}

function useOpenMailCard(listed: readonly MailCard[]): (card: MailCard) => void {
  const router = useRouter();
  const onOwnTab = useOnOwnTab();
  const chatAskRoute = useChatAskRoute();

  return (card) => {
    if (card.kind === FEED_ENTRY.MANAGER_THREAD) {
      const { agentId, rootId } = card.thread;
      const ask = card.asks.findLast(({ item }) => item.status === INBOX_STATUS.OPEN)?.item;

      const asked = ask === undefined ? undefined : chatAskRoute(ask.id, CHAT_ASK_FOCUS.ASK, ask);

      router.push(onOwnTab(asked ?? iosChatThreadRoute(agentId, rootId)));

      return;
    }

    const { item } = card;
    const chat = chatAskRoute(item.id, CHAT_ASK_FOCUS.ASK, item);

    if (chat !== undefined) {
      router.push(onOwnTab(chat));

      return;
    }

    handThreadOrder(
      item.id,
      listed.flatMap((each) => (each.kind === FEED_ENTRY.TASK_THREAD ? [each.item.id] : [])),
    );
    const { pathname, params } = inboxThreadFromList(item.id);
    router.push({ pathname: onOwnTab(pathname), params });
  };
}

function MailList({ viewMenu }: { readonly viewMenu: ReactElement | null }) {
  const { entries, landed, read } = useInboxNeedsYou();
  const readerId = useAppState(selectAccountId);
  const { refresh } = useInboxActs();
  const cards = useMemo(() => recentDeckCards(entries), [entries]);
  const { listed, pick, letGo } = useMailList(cards);
  const { swipesOf, sheet } = useMailActs(letGo);
  const open = useOpenMailCard(listed);

  usePushTargetReady(IOS_CATCH_UP_ROUTE, landed);

  const failure = inboxReadFailure(read);

  const empty =
    listed.length > 0
      ? undefined
      : (inboxNotRead(read) ??
        (landed ? (
          <EmptyState
            title={CATCH_UP_WORDS.CAUGHT_UP}
            description={INBOX_FEED_EMPTY.CAUGHT_UP_LINE}
            symbol={GLYPH.CHECK}
          />
        ) : (
          <EmptyState title={READING_INBOX} symbol={GLYPH.MAIL} loading />
        )));

  return (
    <FacesAtRest>
      <Stack.Screen options={MAIL_BAR} />
      <Stack.Toolbar placement="right">{viewMenu}</Stack.Toolbar>
      <Screen>
        <FabricRowList
          look={LIST_LOOK.PLAIN}
          onSelect={(key) => {
            const card = listed.find((each) => each.key === key);

            if (card === undefined) return;
            pick(key);
            open(card);
          }}
          onRefresh={refresh}
          empty={empty}
        >
          {listed.length === 0 || failure === undefined ? null : (
            <FabricListSection>
              <FailedReadRow
                label={failure.title}
                act={TRY_AGAIN_WORDS}
                onPress={failure.onRetry}
              />
            </FabricListSection>
          )}
          <FabricRowForEach data={listed} keyOf={cardKey}>
            {(card) => <MailCardRow card={card} readerId={readerId} swipes={swipesOf(card)} />}
          </FabricRowForEach>
        </FabricRowList>
      </Screen>
      {sheet}
    </FacesAtRest>
  );
}

export function InboxMailScreen({ viewMenu }: { readonly viewMenu: ReactElement | null }) {
  return <MailList key={useTasksWorkspace()?.id} viewMenu={viewMenu} />;
}

import {
  INBOX_VIEW,
  INBOX_VIEW_WORDS,
  INBOX_VIEWS_LABEL,
  type InboxView,
} from "@repo/settings/inbox-view";
import { GLYPH, type Glyph } from "@repo/ui-native";
import type { ReactElement } from "react";
import type { InboxViewChoice } from "../inbox/inbox-view-choices.js";
import { stackBarMenu } from "../stack-bar-menu.js";

const INBOX_VIEW_GLYPH = {
  [INBOX_VIEW.FEED]: GLYPH.INBOX,
  [INBOX_VIEW.FOCUS]: GLYPH.CARD_STACK,
  [INBOX_VIEW.MAIL]: GLYPH.MAIL,
} as const satisfies Record<InboxView, Glyph>;

export function inboxViewMenu({ shown, view, onView }: InboxViewChoice): ReactElement | null {
  if (shown.length < 2) return null;

  return stackBarMenu(
    {
      label: INBOX_VIEWS_LABEL,
      symbol: INBOX_VIEW_GLYPH[view],
      choices: shown.map((each) => ({
        label: INBOX_VIEW_WORDS[each],
        symbol: INBOX_VIEW_GLYPH[each],
        on: each === view,
        onPress: () => onView(each),
      })),
      actions: [],
    },
    INBOX_VIEWS_LABEL,
  );
}

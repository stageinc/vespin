export const INBOX_VIEW = {
  FEED: "feed",
  FOCUS: "focus",
  MAIL: "mail",
} as const;

export type InboxView = (typeof INBOX_VIEW)[keyof typeof INBOX_VIEW];

export const INBOX_VIEW_WORDS = {
  [INBOX_VIEW.FEED]: "Feed",
  [INBOX_VIEW.FOCUS]: "Focus",
  [INBOX_VIEW.MAIL]: "Mail",
} as const satisfies Record<InboxView, string>;

export const INBOX_VIEWS_LABEL = "Inbox views";

const EVERYONE_VIEWS: readonly InboxView[] = [INBOX_VIEW.FOCUS, INBOX_VIEW.FEED];

const EARLY_ACCESS_VIEWS: readonly InboxView[] = [...EVERYONE_VIEWS, INBOX_VIEW.MAIL];

export function shownInboxViews(earlyAccess: boolean): readonly InboxView[] {
  return earlyAccess ? EARLY_ACCESS_VIEWS : EVERYONE_VIEWS;
}

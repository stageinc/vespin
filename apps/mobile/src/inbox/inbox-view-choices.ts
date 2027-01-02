import { FEATURE_FLAG } from "@repo/features/feature-flags";
import { INBOX_SHOW, type InboxShow, type InboxWhose, MINE } from "@repo/features/inbox-list-model";
import {
  VIEW_CHOICE_KEY,
  type ViewChoiceKey,
  type ViewChoiceValue,
} from "@repo/features/view-choice-wire";
import { INBOX_VIEW, type InboxView, shownInboxViews } from "@repo/settings/inbox-view";
import { heldValue, useHeldValue } from "@repo/ui-native";
import { Option, Schema } from "effect";
import { Settings } from "react-native";
import { useFeatureFlag } from "../early-access.js";
import {
  type DeviceKept,
  deviceKept,
  useDeviceKeptMovedUp,
  useViewChoice,
} from "../view-choices.js";

const CHOICE_REFUSED = "Couldn't change what the Inbox shows.";

const DEVICE_KEPT = {
  SCOPE: deviceKept("inboxScope", Schema.Literals(Object.values(INBOX_SHOW))),
} as const;

type InboxChoice<Key extends ViewChoiceKey> = readonly [
  ViewChoiceValue<Key>,
  (next: ViewChoiceValue<Key>) => void,
];

function useInboxChoice<Key extends ViewChoiceKey>(
  key: Key,
  fallback: ViewChoiceValue<Key>,
): InboxChoice<Key> {
  const { value, choose } = useViewChoice(key, null, CHOICE_REFUSED);

  return [Option.getOrElse(value, () => fallback), choose];
}

function useMovedUpChoice<Key extends ViewChoiceKey>(
  key: Key,
  kept: DeviceKept<ViewChoiceValue<Key>>,
  fallback: ViewChoiceValue<Key>,
): InboxChoice<Key> {
  const choice = useViewChoice(key, null, CHOICE_REFUSED);
  const left = useHeldValue(kept.left);

  useDeviceKeptMovedUp(choice, kept);

  return [Option.getOrElse(choice.value, () => left ?? fallback), choice.choose];
}

export interface InboxScope {
  readonly show: InboxShow;
  readonly choose: (show: InboxShow) => void;
}

export function useInboxScope(): InboxScope {
  const [show, choose] = useMovedUpChoice(
    VIEW_CHOICE_KEY.INBOX_SHOW,
    DEVICE_KEPT.SCOPE,
    INBOX_SHOW.OPEN,
  );

  return { show, choose };
}

export interface InboxWhoseChoice {
  readonly whose: InboxWhose;
  readonly onWhose: (whose: InboxWhose) => void;
}

export function useInboxWhose(): InboxWhoseChoice {
  const [whose, onWhose] = useInboxChoice(VIEW_CHOICE_KEY.INBOX_WHOSE, MINE);

  return { whose, onWhose };
}

export interface InboxPinnedFirst {
  readonly pinnedFirst: boolean;
  readonly onPinnedFirst: (pinnedFirst: boolean) => void;
}

export function useInboxPinnedFirst(): InboxPinnedFirst {
  const [pinnedFirst, onPinnedFirst] = useInboxChoice(VIEW_CHOICE_KEY.INBOX_PINNED_FIRST, true);

  return { pinnedFirst, onPinnedFirst };
}

const KEPT_VIEW = "inboxView";

const keptView = heldValue(
  Option.getOrElse(
    Schema.decodeUnknownOption(Schema.Literals(Object.values(INBOX_VIEW)))(Settings.get(KEPT_VIEW)),
    (): InboxView => INBOX_VIEW.FOCUS,
  ),
);

function chooseInboxView(view: InboxView): void {
  Settings.set({ [KEPT_VIEW]: view });
  keptView.set(view);
}

export interface InboxViewChoice {
  readonly shown: readonly InboxView[];
  readonly view: InboxView;
  readonly onView: (view: InboxView) => void;
}

export function useInboxView(): InboxViewChoice {
  const earlyAccess = useFeatureFlag(FEATURE_FLAG.INBOX_VIEWS);
  const kept = useHeldValue(keptView);

  const shown: readonly InboxView[] = shownInboxViews(earlyAccess).filter(
    (view) => view !== INBOX_VIEW.FEED,
  );

  return {
    shown,
    view: shown.includes(kept) ? kept : INBOX_VIEW.FOCUS,
    onView: chooseInboxView,
  };
}

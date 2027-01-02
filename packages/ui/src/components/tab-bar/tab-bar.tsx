import type { ReactNode } from "react";
import { CHOICE_BAR_LOOK, ChoiceBar, type ChoiceBarProps } from "../choice-bar/choice-bar.js";
import { PANE_BAR_FRAME, PaneBar, type PaneBarMenu } from "../pane-bar/pane-bar.js";

type DistributiveOmit<Props, Key extends PropertyKey> = Props extends unknown
  ? Omit<Props, Key>
  : never;

export type TabBarProps<Value extends string> = DistributiveOmit<ChoiceBarProps<Value>, "look"> & {
  actions?: ReactNode;
  menu?: PaneBarMenu | undefined;
};

export function TabBar<Value extends string>({
  actions,
  menu,
  ...tabs
}: TabBarProps<Value>): React.JSX.Element {
  return (
    <PaneBar
      frame={PANE_BAR_FRAME.TABS}
      middle={<ChoiceBar<Value> {...tabs} look={CHOICE_BAR_LOOK.UNDERLINE} />}
      actions={actions}
      menu={menu}
    />
  );
}

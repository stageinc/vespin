import {
  ENTITY_ICON,
  ENTITY_KIND_ICON,
  type EntityIcon,
  type EntityKind,
} from "@repo/features/entity-kind";
import type { TaskStatus } from "@repo/features/task-wire";
import { AppIcon, ProductMark } from "@repo/ui";
import { GLYPH } from "@repo/ui/icons";
import { TaskStatusMark } from "./task-marks.js";

const ICON_GLYPH: Readonly<Record<EntityIcon, () => React.JSX.Element>> = {
  [ENTITY_ICON.TASK]: GLYPH.TASK,
  [ENTITY_ICON.HEADING]: GLYPH.HEADING,
  [ENTITY_ICON.VERSION]: GLYPH.VERSION_CHANGES,
  [ENTITY_ICON.COMMENT]: GLYPH.COMMENT,
  [ENTITY_ICON.PAGE]: GLYPH.PAGE,
  [ENTITY_ICON.AGENT]: GLYPH.AGENT,
  [ENTITY_ICON.PRODUCT]: () => <ProductMark glyph />,
  [ENTITY_ICON.CHANGES]: GLYPH.PULL_REQUEST_CHANGES,
  [ENTITY_ICON.PULL_REQUEST]: GLYPH.PULL_REQUEST,
  [ENTITY_ICON.ISSUE]: GLYPH.ISSUE,
  [ENTITY_ICON.WEBSITE]: GLYPH.WEBSITE,
  [ENTITY_ICON.HOME]: GLYPH.HOME,
  [ENTITY_ICON.INBOX]: GLYPH.INBOX,
  [ENTITY_ICON.THREAD]: GLYPH.THREAD,
  [ENTITY_ICON.AUTOMATION]: GLYPH.AUTOMATION,
  [ENTITY_ICON.SETTINGS]: GLYPH.SETTINGS,
  [ENTITY_ICON.PERSON]: GLYPH.PERSON,
  [ENTITY_ICON.PEOPLE]: GLYPH.PEOPLE,
  [ENTITY_ICON.ADMIN]: GLYPH.ADMIN,
  [ENTITY_ICON.FILE]: GLYPH.FILE,
  [ENTITY_ICON.FOLDER]: GLYPH.FOLDER,
  [ENTITY_ICON.MCP_SERVER]: GLYPH.MCP_SERVER,
  [ENTITY_ICON.SKILL]: GLYPH.SKILL,
  [ENTITY_ICON.REPOSITORY]: GLYPH.REPOSITORY,
  [ENTITY_ICON.WORKSPACE]: GLYPH.WORKSPACE,
  [ENTITY_ICON.DATE]: GLYPH.DATE,
  [ENTITY_ICON.MAC_APP]: () => <AppIcon />,
  [ENTITY_ICON.COMPUTER_USE]: GLYPH.COMPUTER_USE,
  [ENTITY_ICON.MACHINE]: GLYPH.DESKTOP,
};

export function EntityGlyph({ kind }: { kind: EntityKind }): React.JSX.Element {
  const Glyph = ICON_GLYPH[ENTITY_KIND_ICON[kind]];

  return <Glyph />;
}

export function TaskStatusGlyph({ status }: { status: TaskStatus }): React.JSX.Element {
  return <TaskStatusMark status={status} />;
}

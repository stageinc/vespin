import type { InboxAnyHolder, InboxGroup } from "@repo/features/inbox-list-model";
import {
  type SpotlightItem,
  type SpotlightTask,
  spotlightIndexKeeper,
  spotlightItems,
} from "@repo/features/ios-system-activity";
import type { TaskSummary } from "@repo/features/task-wire";
import type { Workspace } from "@repo/features/workspace-wire";
import { selectInboxReader } from "@repo/host/app-state-reads";
import { useEntityReads } from "@repo/host/react";
import { useEffect, useRef } from "react";
import { useAwayFromFront } from "../away-from-front.js";
import { useAppState } from "../host/use-app-state.js";
import { useInboxGroupsRead } from "../inbox/inbox-groups.js";
import { useTasksWorkspace } from "../tasks/tasks-workspace.js";
import { systemActivityModule } from "./system-activity-module.js";

const NONE: readonly never[] = [];

const SPOTLIGHT_SETTLE_MS = 2000;

interface SpotlightReads {
  readonly workspace: Workspace;
  readonly groups: readonly InboxGroup<InboxAnyHolder>[];
  readonly readerId: string | undefined;
}

function refused(cause: unknown): void {
  console.error("Failed to update the Spotlight index.", cause);
}

const spotlightIndex = spotlightIndexKeeper(systemActivityModule, refused);

function spotlightTaskOf({ id, name, status, workspaceId }: TaskSummary): SpotlightTask {
  return { id, name, status, workspaceId };
}

function spotlightItemsOf(
  read: SpotlightReads,
  tasks: readonly SpotlightTask[],
): readonly SpotlightItem[] {
  const { workspace, groups, readerId } = read;
  const threads = groups.flatMap(({ holder, items }) => items.map((item) => ({ holder, item })));

  return spotlightItems({ workspace, tasks, threads, readerId });
}

function SpotlightBuilder({ workspace }: { readonly workspace: Workspace }) {
  const { tasks } = useEntityReads();
  const inbox = useInboxGroupsRead(workspace.id);
  const readerId = useAppState(selectInboxReader);
  const read = inbox.read;
  const latest = useRef<SpotlightReads | undefined>(undefined);
  const built = useRef(false);
  const settling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (!read) return undefined;
    latest.current = { workspace, groups: inbox.groups, readerId };

    const build = () => {
      settling.current = undefined;
      const lists = latest.current;

      if (lists === undefined) return;

      const listed = tasks.inWorkspace(lists.workspace.id).map(spotlightTaskOf);

      spotlightIndex(true, spotlightItemsOf(lists, listed));
    };

    const arm = () => {
      if (settling.current === undefined) settling.current = setTimeout(build, SPOTLIGHT_SETTLE_MS);
    };

    if (built.current) arm();
    else {
      built.current = true;
      build();
    }

    return tasks.listen(arm);
  }, [read, workspace, inbox.groups, readerId, tasks]);
  useEffect(() => () => clearTimeout(settling.current), []);

  return null;
}

export function SpotlightIndex({ signedIn }: { readonly signedIn: boolean }) {
  const workspace = useTasksWorkspace();
  const workspaceId = workspace?.id;
  const away = useAwayFromFront();
  const chosenBefore = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!signedIn) spotlightIndex(false, NONE);
  }, [signedIn]);
  useEffect(() => {
    const before = chosenBefore.current;
    chosenBefore.current = workspaceId;

    if (signedIn && before !== undefined && workspaceId !== undefined && before !== workspaceId) {
      spotlightIndex(true, NONE);
    }
  }, [signedIn, workspaceId]);

  return signedIn && away && workspace !== undefined ? (
    <SpotlightBuilder workspace={workspace} />
  ) : null;
}

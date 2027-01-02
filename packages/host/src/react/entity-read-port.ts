import type { ListedAgent } from "@repo/features/agent-wire";
import type { TaskSummary } from "@repo/features/task-wire";
import type { Collection } from "@tanstack/db";
import { createContext, useContext } from "react";
import { type OpenTaskCount, openTaskCount } from "../open-task-count.js";
import type { ReadWindow } from "../read-window.js";
import type { TaskListCollections } from "../task-list-following.js";
import { type AskedRows, askedRows, type RowGroupOf } from "../task-list-row-readers.js";
import {
  type AgentWindow,
  agentWindowWhere,
  byCodeUnit,
  managerAskedForAgent,
  managerAskedForTask,
  newestTaskFirst,
  parentOfTask,
  starterOfAgent,
  type TaskWindow,
  taskOfAgent,
  taskWindowWhere,
  workspaceOfAgent,
  workspaceOfManager,
  workspaceOfTask,
} from "../task-list-windows.js";
import { useTaskListGroupsRead, useTaskListRow, useTaskListRowsOf } from "./task-list.js";
import { useWindow } from "./use-window.js";

export const TASK_GROUP = {
  PARENT: "parent",
  WORKSPACE: "workspace",
  MANAGER_ASKED: "manager-asked",
} as const;

type TaskGroup = (typeof TASK_GROUP)[keyof typeof TASK_GROUP];

export const AGENT_GROUP = {
  TASK: "task",
  WORKSPACE: "workspace",
  WORKSPACE_MANAGERS: "workspace-managers",
  STARTER: "starter",
  MANAGER_ASKED: "manager-asked",
} as const;

export type AgentGroup = (typeof AGENT_GROUP)[keyof typeof AGENT_GROUP];

export interface EntityChange<Row> {
  readonly type: "insert" | "update" | "delete";
  readonly value: Row;
  readonly previousValue?: Row | undefined;
}

interface EntityReads<Row extends object, Window, Group> {
  readonly row: (id: string) => Row | undefined;
  readonly holdsAny: () => boolean;
  readonly listen: (heard: () => void) => () => void;
  readonly asked: (moved: (change: EntityChange<Row>) => boolean) => AskedRows<Row>;
  readonly useRow: (id: string | undefined) => Row | undefined;
  readonly useRowsOf: (ids: readonly string[]) => readonly Row[];
  readonly useWindow: (window: Window | undefined) => ReadWindow<Row>;
  readonly useGroups: (group: Group, ids: readonly string[]) => ReadWindow<Row>;
}

export interface EntityReadPort {
  readonly tasks: EntityReads<TaskSummary, TaskWindow, TaskGroup> & {
    readonly inWorkspace: (workspaceId: string) => readonly TaskSummary[];
    readonly openCount: (workspaceId: string) => OpenTaskCount;
  };
  readonly agents: EntityReads<ListedAgent, AgentWindow, AgentGroup>;
}

const TASK_GROUP_OF: Readonly<Record<TaskGroup, RowGroupOf<TaskSummary>>> = {
  [TASK_GROUP.PARENT]: parentOfTask,
  [TASK_GROUP.WORKSPACE]: workspaceOfTask,
  [TASK_GROUP.MANAGER_ASKED]: managerAskedForTask,
};

const AGENT_GROUP_OF: Readonly<Record<AgentGroup, RowGroupOf<ListedAgent>>> = {
  [AGENT_GROUP.TASK]: taskOfAgent,
  [AGENT_GROUP.WORKSPACE]: workspaceOfAgent,
  [AGENT_GROUP.WORKSPACE_MANAGERS]: workspaceOfManager,
  [AGENT_GROUP.STARTER]: starterOfAgent,
  [AGENT_GROUP.MANAGER_ASKED]: managerAskedForAgent,
};

function oldestAgentFirst(one: ListedAgent, other: ListedAgent): number {
  return one.createdAt - other.createdAt || byCodeUnit(one.id, other.id);
}

function rowReads<Row extends object>(collection: Collection<Row, string>) {
  return {
    row: (id: string) => collection.get(id),
    holdsAny: () => collection.size > 0,
    listen: (heard: () => void) => {
      const subscription = collection.subscribeChanges(heard, { includeInitialState: false });

      return () => subscription.unsubscribe();
    },
    asked: (moved: (change: EntityChange<Row>) => boolean) => askedRows(collection, moved),
    useRow: (id: string | undefined) => useTaskListRow(collection, id),
    useRowsOf: (ids: readonly string[]) => useTaskListRowsOf(collection, ids),
  };
}

export function entityReadsInMemory({
  tasks,
  agents,
}: Pick<TaskListCollections, "tasks" | "agents">): EntityReadPort {
  return {
    tasks: {
      ...rowReads(tasks),
      useWindow: (window) =>
        useWindow((q) =>
          window === undefined
            ? undefined
            : q
                .from({ task: tasks })
                .where(({ task }) => taskWindowWhere(task, window))
                .orderBy(({ task }) => task.createdAt, "desc")
                .orderBy(({ task }) => task.id, { direction: "desc", stringSort: "lexical" }),
        ),
      useGroups: (group, ids) =>
        useTaskListGroupsRead(tasks, TASK_GROUP_OF[group], ids, newestTaskFirst),
      inWorkspace: (workspaceId) =>
        [...tasks.values()].filter((task) => task.workspaceId === workspaceId),
      openCount: (workspaceId) => openTaskCount(tasks, workspaceId),
    },
    agents: {
      ...rowReads(agents),
      useWindow: (window) =>
        useWindow((q) =>
          window === undefined
            ? undefined
            : q
                .from({ agent: agents })
                .where(({ agent }) => agentWindowWhere(agent, window))
                .orderBy(({ agent }) => agent.createdAt)
                .orderBy(({ agent }) => agent.id, { stringSort: "lexical" }),
        ),
      useGroups: (group, ids) =>
        useTaskListGroupsRead(agents, AGENT_GROUP_OF[group], ids, oldestAgentFirst),
    },
  };
}

const EntityReadContext = createContext<EntityReadPort | undefined>(undefined);

export const EntityReadProvider = EntityReadContext.Provider;

export function useEntityReads(): EntityReadPort {
  const reads = useContext(EntityReadContext);

  if (reads === undefined) {
    throw new Error("Tasks and agents are read outside `EntityReadProvider`.");
  }

  return reads;
}

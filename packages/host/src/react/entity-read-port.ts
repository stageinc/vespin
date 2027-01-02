import type { ListedAgent } from "@repo/features/agent-wire";
import type { TaskSummary } from "@repo/features/task-wire";
import { createContext, useContext, useMemo, useState, useSyncExternalStore } from "react";
import type { GroupAsked, ListedIds, NamedIds } from "../listed-ids.js";
import { type ListedRows, type RowsWindow, rowsWindow } from "../listed-rows.js";
import { type OpenTaskCount, openTaskCount } from "../open-task-count.js";
import { type ReadWindow, WINDOW_READ } from "../read-window.js";
import { type AskedRows, askedRows, type RowGroupOf } from "../task-list-row-readers.js";
import {
  AGENT_GROUP,
  AGENT_WINDOW,
  type AgentGroup,
  type AgentWindow,
  agentWindowHolds,
  managerAskedForAgent,
  managerAskedForTask,
  newestTaskFirst,
  oldestAgentFirst,
  parentOfTask,
  starterOfAgent,
  TASK_GROUP,
  TASK_WINDOW,
  type TaskGroup,
  type TaskWindow,
  taskOfAgent,
  taskWindowHolds,
  workspaceOfAgent,
  workspaceOfManager,
  workspaceOfTask,
} from "../task-list-windows.js";
import { useSameKeys, useTaskListRow, useTaskListRowsOf } from "./task-list.js";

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

export interface EntityRows {
  readonly tasks: ListedRows<TaskSummary>;
  readonly agents: ListedRows<ListedAgent>;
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

const READING: ReadWindow<never> = { status: WINDOW_READ.READING };

const NO_ROWS: readonly never[] = [];

const NONE: RowsWindow<never> = { read: () => NO_ROWS, listen: () => () => undefined };

interface WindowKind<Row extends object, Window, Group> {
  readonly rows: ListedRows<Row>;
  readonly named: NamedIds<Window | GroupAsked<Group>>;
  readonly namedOutright: (window: Window) => readonly string[] | undefined;
  readonly windowHolds: (window: Window) => (row: Row) => boolean;
  readonly groupOf: (group: Group) => RowGroupOf<Row>;
  readonly order: (one: Row, other: Row) => number;
}

function useSameWindow<Window>(asked: Window): Window {
  const [held, hold] = useState(asked);
  const same = held === asked || JSON.stringify(held) === JSON.stringify(asked);

  if (!same) hold(asked);

  return same ? held : asked;
}

function useRowsRead<Row>(window: RowsWindow<Row> | undefined): ReadWindow<Row> {
  const { listen, read } = window ?? NONE;
  const rows = useSyncExternalStore(listen, read, read);

  return useMemo(
    () => (window === undefined ? READING : { status: WINDOW_READ.ROWS, rows, settled: true }),
    [window, rows],
  );
}

function entityReads<
  Row extends { readonly id: string },
  Window extends object,
  Group extends string,
>(kind: WindowKind<Row, Window, Group>) {
  const { rows, named, namedOutright, windowHolds, groupOf, order } = kind;

  const windowOf = (window: Window): RowsWindow<Row> =>
    rowsWindow(rows, {
      named: () => namedOutright(window) ?? named(window),
      holds: windowHolds(window),
      order,
    });

  const groupsOf = (group: Group, among: readonly string[]): RowsWindow<Row> => {
    const asked = new Set<string | null | undefined>(among);
    const of = groupOf(group);

    return rowsWindow(rows, {
      named: () => (among.length === 0 ? among : named({ group, among })),
      holds: (row) => asked.has(of(row)),
      order,
    });
  };

  const reads: EntityReads<Row, Window, Group> = {
    row: rows.get,
    holdsAny: () => rows.size > 0,
    listen: (heard) => {
      const subscription = rows.subscribeChanges(heard, { includeInitialState: false });

      return () => subscription.unsubscribe();
    },
    asked: (moved) => askedRows(rows, moved),
    useRow: (id) => useTaskListRow(rows, id),
    useRowsOf: (ids) => useTaskListRowsOf(rows, ids),
    useWindow: (window) => {
      const asked = useSameWindow(window);

      return useRowsRead(
        useMemo(() => (asked === undefined ? undefined : windowOf(asked)), [asked]),
      );
    },
    useGroups: (group, ids) => {
      const among = useSameKeys(ids);

      return useRowsRead(useMemo(() => groupsOf(group, among), [group, among]));
    },
  };

  return { reads, windowOf };
}

export function entityReadsOver(rows: EntityRows, named: Partial<ListedIds> = {}): EntityReadPort {
  const tasks = entityReads<TaskSummary, TaskWindow, TaskGroup>({
    rows: rows.tasks,
    named: (asked) => named.tasks?.(asked),
    namedOutright: (window) => (window.kind === TASK_WINDOW.IDS ? window.ids : undefined),
    windowHolds: taskWindowHolds,
    groupOf: (group) => TASK_GROUP_OF[group],
    order: newestTaskFirst,
  });

  const agents = entityReads<ListedAgent, AgentWindow, AgentGroup>({
    rows: rows.agents,
    named: (asked) => named.agents?.(asked),
    namedOutright: (window) => (window.kind === AGENT_WINDOW.IDS ? window.ids : undefined),
    windowHolds: agentWindowHolds,
    groupOf: (group) => AGENT_GROUP_OF[group],
    order: oldestAgentFirst,
  });

  return {
    tasks: {
      ...tasks.reads,
      inWorkspace: (workspaceId) =>
        tasks.windowOf({ kind: TASK_WINDOW.WORKSPACE, workspaceId }).read(),
      openCount: (workspaceId) => openTaskCount(rows.tasks, workspaceId),
    },
    agents: agents.reads,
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

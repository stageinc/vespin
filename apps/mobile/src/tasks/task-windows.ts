import { agentWorking } from "@repo/features/agent-status";
import type { AgentPullRequest, ListedAgent } from "@repo/features/agent-wire";
import type { ManagerFace } from "@repo/features/manager-face";
import { TASK_LIVE_WINDOW_MILLIS } from "@repo/features/task-list-live";
import type {
  ListedPullRequest,
  TaskPullRequestLine,
  TaskPullRequests,
  TaskStatus,
  TaskSummary,
} from "@repo/features/task-wire";
import {
  AGENT_GROUP,
  type AgentGroup,
  type EntityChange,
  TASK_GROUP,
  useEntityReads,
} from "@repo/host/react";
import { type ReadWindow, WINDOW_READ, windowRows } from "@repo/host/read-window";
import type { AskedRows } from "@repo/host/task-list-row-readers";
import {
  type AgentWindow,
  byCodeUnit,
  placeOfPullRequest,
  TASK_WINDOW,
  type TaskWindow,
  taskOfPullRequest,
} from "@repo/host/task-list-windows";
import { useEffect, useMemo, useReducer, useState, useSyncExternalStore } from "react";
import {
  useTaskListCollections,
  useTaskListGroupsRead,
  useTaskListRow,
  useTaskListRowsOf,
} from "../host/host-provider.js";

const NO_IDS: readonly string[] = [];

const NO_ROWS: readonly never[] = [];

function byAgentOfPullRequest(one: ListedPullRequest, other: ListedPullRequest): number {
  return byCodeUnit(one.agentId, other.agentId);
}

const READING: ReadWindow<never> = { status: WINDOW_READ.READING };

function useAgentsInGroup(group: AgentGroup, id: string | undefined): ReadWindow<ListedAgent> {
  const { agents } = useEntityReads();
  const read = agents.useGroups(group, id === undefined ? NO_IDS : [id]);

  return id === undefined ? READING : read;
}

export function useTasksAskedByManager(managerId: string | undefined): readonly TaskSummary[] {
  const { tasks } = useEntityReads();
  const asked = managerId === undefined ? NO_IDS : [managerId];

  return windowRows(tasks.useGroups(TASK_GROUP.MANAGER_ASKED, asked));
}

export function useAgentsAskedByManager(managerId: string | undefined): readonly ListedAgent[] {
  return windowRows(useAgentsInGroup(AGENT_GROUP.MANAGER_ASKED, managerId));
}

export function useAgentsStartedBy(agentId: string): readonly ListedAgent[] {
  return windowRows(useAgentsInGroup(AGENT_GROUP.STARTER, agentId));
}

export function useWorkspaceAgents(workspaceId: string | undefined): readonly ListedAgent[] {
  return windowRows(useAgentsInGroup(AGENT_GROUP.WORKSPACE, workspaceId));
}

export function useManagersRead(workspaceId: string | undefined): ReadWindow<ListedAgent> {
  return useAgentsInGroup(AGENT_GROUP.WORKSPACE_MANAGERS, workspaceId);
}

export function useAgentPullRequestsAt(place: string | undefined): readonly ListedPullRequest[] {
  const { agentPullRequests } = useTaskListCollections();
  const asked = place === undefined ? NO_IDS : [place];

  return windowRows(
    useTaskListGroupsRead(agentPullRequests, placeOfPullRequest, asked, byAgentOfPullRequest),
  );
}

export function useTaskWindowRead(window: TaskWindow | undefined): ReadWindow<TaskSummary> {
  return useEntityReads().tasks.useWindow(window);
}

export function useTaskWindow(window: TaskWindow | undefined): readonly TaskSummary[] {
  return windowRows(useTaskWindowRead(window));
}

export function useAgentWindowRead(window: AgentWindow | undefined): ReadWindow<ListedAgent> {
  return useEntityReads().agents.useWindow(window);
}

export function useAgentWindow(window: AgentWindow | undefined): readonly ListedAgent[] {
  return windowRows(useAgentWindowRead(window));
}

export function useTaskRow(taskId: string | undefined): TaskSummary | undefined {
  return useEntityReads().tasks.useRow(taskId);
}

export function useAgentRow(agentId: string | undefined): ListedAgent | undefined {
  return useEntityReads().agents.useRow(agentId);
}

export function useTaskRowsOf(taskIds: readonly string[]): readonly TaskSummary[] {
  return useEntityReads().tasks.useRowsOf(taskIds);
}

export function useAgentRowsOf(agentIds: readonly string[]): readonly ListedAgent[] {
  return useEntityReads().agents.useRowsOf(agentIds);
}

export function useRecentTasksRead(reading = true): ReadWindow<TaskSummary> {
  const [since] = useState(() => Date.now() - TASK_LIVE_WINDOW_MILLIS);

  return useTaskWindowRead(reading ? { kind: TASK_WINDOW.RECENT, since } : undefined);
}

export function useRecentTasks(reading = true): readonly TaskSummary[] {
  return windowRows(useRecentTasksRead(reading));
}

export function useTaskChildrenOf(parentIds: readonly string[]): readonly TaskSummary[] {
  return windowRows(useEntityReads().tasks.useGroups(TASK_GROUP.PARENT, parentIds));
}

export function useWorkspaceTasks(workspaceId: string | undefined): readonly TaskSummary[] {
  const { tasks } = useEntityReads();
  const asked = workspaceId === undefined ? NO_IDS : [workspaceId];

  return windowRows(tasks.useGroups(TASK_GROUP.WORKSPACE, asked));
}

export function useAgentsOnTasksRead(
  taskIds: readonly string[],
  archived: boolean,
): ReadWindow<ListedAgent> {
  const read = useEntityReads().agents.useGroups(AGENT_GROUP.TASK, taskIds);

  return useMemo(
    () =>
      archived || read.status !== WINDOW_READ.ROWS
        ? read
        : { ...read, rows: read.rows.filter((agent) => agent.archivedAt === undefined) },
    [read, archived],
  );
}

export function useAgentsOnTasks(
  taskIds: readonly string[],
  archived: boolean,
): readonly ListedAgent[] {
  return windowRows(useAgentsOnTasksRead(taskIds, archived));
}

export function useTaskPullRequestsOf(taskIds: readonly string[]): readonly TaskPullRequests[] {
  const { taskPullRequests } = useTaskListCollections();

  return useTaskListRowsOf(taskPullRequests, taskIds);
}

export function useAgentPullRequestsOf(agentIds: readonly string[]): readonly ListedPullRequest[] {
  const { agentPullRequests } = useTaskListCollections();

  return useTaskListRowsOf(agentPullRequests, agentIds);
}

export function useAgentPullRequestsOnTasks(
  taskIds: readonly string[],
): readonly ListedPullRequest[] {
  const { agentPullRequests } = useTaskListCollections();

  return windowRows(
    useTaskListGroupsRead(agentPullRequests, taskOfPullRequest, taskIds, byAgentOfPullRequest),
  );
}

export function useTaskPullRequestsRow(taskId: string | undefined): TaskPullRequests | undefined {
  const { taskPullRequests } = useTaskListCollections();

  return useTaskListRow(taskPullRequests, taskId);
}

export function useTaskAgentPullRequests(
  taskId: string | undefined,
): readonly (AgentPullRequest | TaskPullRequestLine)[] {
  const named = taskId === undefined ? NO_IDS : [taskId];
  const marked = useAgentPullRequestsOnTasks(named);
  const listed = useTaskPullRequestsRow(taskId)?.pullRequests ?? NO_ROWS;

  return useMemo(() => {
    if (taskId === undefined) return NO_ROWS;
    const own = marked.filter((each) => each.taskId === taskId).map((each) => each.pullRequest);

    return [...own, ...listed];
  }, [taskId, marked, listed]);
}

export function useAgentPullRequestRow(agentId: string | undefined): ListedPullRequest | undefined {
  const { agentPullRequests } = useTaskListCollections();

  return useTaskListRow(agentPullRequests, agentId);
}

export function useAgentPullRequestLines(agentId: string | undefined): readonly AgentPullRequest[] {
  const named = agentId === undefined || agentId === "" ? undefined : agentId;
  const marked = useAgentPullRequestRow(named);

  return useMemo(() => (marked === undefined ? NO_ROWS : [marked.pullRequest]), [marked]);
}

export function useTaskListHoldsAnyTask(): boolean {
  const { tasks } = useEntityReads();

  return useSyncExternalStore(tasks.listen, tasks.holdsAny);
}

export interface TaskListMarks {
  readonly taskStatus: (taskId: string) => TaskStatus | undefined;
  readonly agent: (agentId: string) => ListedAgent | undefined;
}

function sameFace(one: ManagerFace | undefined, other: ManagerFace | undefined): boolean {
  return (
    one?.character === other?.character &&
    one?.color === other?.color &&
    one?.emoji === other?.emoji
  );
}

function sameAgentMark(one: ListedAgent, other: ListedAgent): boolean {
  return (
    one.model === other.model &&
    sameFace(one.face, other.face) &&
    agentWorking(one) === agentWorking(other)
  );
}

function useMovesOf<Row extends object>(rows: AskedRows<Row>): number {
  const [moves, move] = useReducer((count: number) => count + 1, 0);

  useEffect(() => rows.listen(move), [rows]);

  return moves;
}

function taskMarkMoved(
  change: EntityChange<{ readonly status?: TaskStatus | undefined }>,
): boolean {
  return (
    change.type !== "update" ||
    change.previousValue === undefined ||
    change.previousValue.status !== change.value.status
  );
}

function listedAgentMarkMoved(change: EntityChange<ListedAgent>): boolean {
  return (
    change.type !== "update" ||
    change.previousValue === undefined ||
    !sameAgentMark(change.previousValue, change.value)
  );
}

export function useTaskListMarks(): TaskListMarks {
  const { tasks, agents } = useEntityReads();
  const taskRows = useMemo(() => tasks.asked(taskMarkMoved), [tasks]);
  const agentRows = useMemo(() => agents.asked(listedAgentMarkMoved), [agents]);
  const taskMoves = useMovesOf(taskRows);
  const agentMoves = useMovesOf(agentRows);

  return useMemo(
    () => ({
      taskStatus: (taskId) => taskRows.read(taskId)?.status,
      agent: (agentId) => agentRows.read(agentId),
    }),
    [taskRows, agentRows, taskMoves, agentMoves],
  );
}

export function useHeldAgentOf(): (agentId: string) => ListedAgent | undefined {
  return useEntityReads().agents.row;
}

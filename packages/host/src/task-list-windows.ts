import { AGENT_KIND, agentWorksForPerson, type ListedAgent } from "@repo/features/agent-wire";
import { pullRequestAddressOf } from "@repo/features/link-grammar";
import { isTaskSettled, type ListedPullRequest, type TaskSummary } from "@repo/features/task-wire";
import { and, eq, type IR, inArray, isUndefined, or, type Ref } from "@tanstack/db";

export const TASK_WINDOW = {
  OPEN: "open",
  IDS: "ids",
  NUMBERS: "numbers",
  PERSON: "person",
  ABOUT_AGENT: "about-agent",
  RECENT: "recent",
  WORKSPACE: "workspace",
} as const;

export type TaskWindow =
  | { readonly kind: typeof TASK_WINDOW.OPEN; readonly workspaceId: string | undefined }
  | { readonly kind: typeof TASK_WINDOW.IDS; readonly ids: readonly string[] }
  | { readonly kind: typeof TASK_WINDOW.NUMBERS; readonly numbers: readonly number[] }
  | {
      readonly kind: typeof TASK_WINDOW.PERSON;
      readonly workspaceId: string | undefined;
      readonly userId: string;
    }
  | {
      readonly kind: typeof TASK_WINDOW.ABOUT_AGENT;
      readonly workspaceId: string | undefined;
      readonly agentId: string;
    }
  | { readonly kind: typeof TASK_WINDOW.RECENT; readonly since: number }
  | { readonly kind: typeof TASK_WINDOW.WORKSPACE; readonly workspaceId: string | undefined };

export const AGENT_WINDOW = {
  IDS: "ids",
  WORKING_FOR_MEMBER: "working-for-member",
  WORKSPACE: "workspace",
} as const;

export type AgentWindow =
  | { readonly kind: typeof AGENT_WINDOW.IDS; readonly ids: readonly string[] }
  | {
      readonly kind: typeof AGENT_WINDOW.WORKING_FOR_MEMBER;
      readonly workspaceId: string | undefined;
      readonly userId: string;
    }
  | {
      readonly kind: typeof AGENT_WINDOW.WORKSPACE;
      readonly workspaceId: string | undefined;
      readonly archived: boolean;
    };

export const TASK_GROUP = {
  PARENT: "parent",
  WORKSPACE: "workspace",
  MANAGER_ASKED: "manager-asked",
} as const;

export type TaskGroup = (typeof TASK_GROUP)[keyof typeof TASK_GROUP];

export const AGENT_GROUP = {
  TASK: "task",
  WORKSPACE: "workspace",
  WORKSPACE_MANAGERS: "workspace-managers",
  STARTER: "starter",
  MANAGER_ASKED: "manager-asked",
} as const;

export type AgentGroup = (typeof AGENT_GROUP)[keyof typeof AGENT_GROUP];

export function parentOfTask(task: TaskSummary): string | undefined {
  return task.parentTaskId;
}

export function workspaceOfTask(task: TaskSummary): string {
  return task.workspaceId;
}

export function byCodeUnit(one: string, other: string): number {
  if (one === other) return 0;

  return one < other ? -1 : 1;
}

export function newestTaskFirst(one: TaskSummary, other: TaskSummary): number {
  return other.createdAt - one.createdAt || byCodeUnit(other.id, one.id);
}

export function oldestAgentFirst(one: ListedAgent, other: ListedAgent): number {
  return one.createdAt - other.createdAt || byCodeUnit(one.id, other.id);
}

export function taskOfAgent(agent: ListedAgent): string | null {
  return agent.taskId;
}

export function taskOfPullRequest(listed: ListedPullRequest): string {
  return listed.taskId;
}

export function managerAskedForTask(task: TaskSummary): string | undefined {
  return task.fromMessage?.agentId;
}

export function managerAskedForAgent(agent: ListedAgent): string | undefined {
  return agent.fromMessage?.agentId;
}

export function starterOfAgent(agent: ListedAgent): string | undefined {
  return agent.archivedAt === undefined ? agent.startedByAgentId : undefined;
}

export function workspaceOfAgent(agent: ListedAgent): string | undefined {
  return agent.archivedAt === undefined ? agent.workspaceId : undefined;
}

export function workspaceOfManager(agent: ListedAgent): string | undefined {
  return agent.kind === AGENT_KIND.MANAGER && agent.taskId === null
    ? workspaceOfAgent(agent)
    : undefined;
}

export function pullRequestPlace(repository: string, number: number): string {
  return `${repository.toLowerCase()}#${number}`;
}

export function placeOfPullRequest(listed: ListedPullRequest): string | undefined {
  const address = pullRequestAddressOf(listed.pullRequest.url);

  return address === undefined ? undefined : pullRequestPlace(address.repository, address.number);
}

interface Placed {
  readonly workspaceId: string;
}

function within(workspaceId: string | undefined, row: Placed): boolean {
  return workspaceId === undefined || row.workspaceId === workspaceId;
}

export function taskWindowHolds(window: TaskWindow): (task: TaskSummary) => boolean {
  switch (window.kind) {
    case TASK_WINDOW.OPEN:
      return (task) =>
        within(window.workspaceId, task) &&
        (!isTaskSettled(task.status) || task.pinnedAt !== undefined);
    case TASK_WINDOW.IDS: {
      const ids = new Set(window.ids);

      return (task) => ids.has(task.id);
    }

    case TASK_WINDOW.NUMBERS: {
      const numbers = new Set(window.numbers);

      return (task) => task.number !== undefined && numbers.has(task.number);
    }

    case TASK_WINDOW.PERSON:
      return (task) =>
        within(window.workspaceId, task) &&
        (task.assignee?.userId === window.userId ||
          task.createdBy?.userId === window.userId ||
          task.ownerId === window.userId);
    case TASK_WINDOW.ABOUT_AGENT:
      return (task) =>
        within(window.workspaceId, task) &&
        (task.origin?.agentId === window.agentId || task.manager?.agentId === window.agentId);
    case TASK_WINDOW.RECENT:
      return (task) => task.updatedAt >= window.since || !isTaskSettled(task.status);
    case TASK_WINDOW.WORKSPACE:
      return (task) => within(window.workspaceId, task);
  }
}

export function agentWorksForWhere(
  agent: Ref<ListedAgent>,
  userId: string,
): IR.BasicExpression<boolean> {
  return or(
    inArray(userId, agent.worksFor),
    and(isUndefined(agent.worksFor), eq(agent.startedBy?.userId, userId)),
  );
}

export function agentWindowHolds(window: AgentWindow): (agent: ListedAgent) => boolean {
  switch (window.kind) {
    case AGENT_WINDOW.IDS: {
      const ids = new Set(window.ids);

      return (agent) => ids.has(agent.id);
    }

    case AGENT_WINDOW.WORKING_FOR_MEMBER:
      return (agent) =>
        within(window.workspaceId, agent) &&
        agent.archivedAt === undefined &&
        agentWorksForPerson(agent, window.userId);
    case AGENT_WINDOW.WORKSPACE:
      return (agent) =>
        within(window.workspaceId, agent) && (window.archived || agent.archivedAt === undefined);
  }
}

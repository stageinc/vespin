import type { AgentsAsked, ListedIds, TasksAsked } from "@repo/host/listed-ids";
import type { KeptReadNow } from "@repo/host/local-database";
import {
  AGENT_GROUP,
  AGENT_WINDOW,
  type AgentGroup,
  TASK_GROUP,
  TASK_WINDOW,
  type TaskGroup,
} from "@repo/host/task-list-windows";
import { AGENT_VIEWPORT, ENTITY_KIND, PLAN_VIEWPORT } from "@repo/sync/store-contract";
import { AGENT_KIND } from "@repo/wire/agents";
import { viewportIds } from "./sqlite-row-store.js";

type IdsRead = ReturnType<typeof viewportIds>;

const AMONG = "IN (SELECT value FROM json_each(?))";

const TASKS_GROUPED: Readonly<Record<TaskGroup, string>> = {
  [TASK_GROUP.PARENT]: `parent_task_id ${AMONG}`,
  [TASK_GROUP.WORKSPACE]: `workspace_id ${AMONG}`,
  [TASK_GROUP.MANAGER_ASKED]: `from_message_agent_id ${AMONG}`,
};

const AGENTS_GROUPED: Readonly<Record<AgentGroup, string>> = {
  [AGENT_GROUP.TASK]: `task_id ${AMONG}`,
  [AGENT_GROUP.WORKSPACE]: `workspace_id ${AMONG} AND archived_at IS NULL`,
  [AGENT_GROUP.WORKSPACE_MANAGERS]: `workspace_id ${AMONG} AND kind = '${AGENT_KIND.MANAGER}' AND task_id IS NULL AND archived_at IS NULL`,
  [AGENT_GROUP.STARTER]: `started_by_agent_id ${AMONG} AND archived_at IS NULL`,
  [AGENT_GROUP.MANAGER_ASKED]: `from_message_agent_id ${AMONG}`,
};

function grouped(table: "tasks" | "agents", where: string, among: readonly (string | number)[]) {
  return { sql: `SELECT id FROM ${table} WHERE ${where}`, params: [JSON.stringify(among)] };
}

const plans = (where: Parameters<typeof viewportIds<typeof ENTITY_KIND.PLAN>>[0]["where"]) =>
  viewportIds({ kind: ENTITY_KIND.PLAN, where });

const agents = (where: Parameters<typeof viewportIds<typeof ENTITY_KIND.AGENT>>[0]["where"]) =>
  viewportIds({ kind: ENTITY_KIND.AGENT, where });

function tasksRead(asked: TasksAsked): IdsRead {
  if ("group" in asked) return grouped("tasks", TASKS_GROUPED[asked.group], asked.among);

  switch (asked.kind) {
    case TASK_WINDOW.OPEN:
      return plans({ by: PLAN_VIEWPORT.OPEN_OR_PINNED, workspaceId: asked.workspaceId });
    case TASK_WINDOW.IDS:
      return grouped("tasks", `id ${AMONG}`, asked.ids);
    case TASK_WINDOW.NUMBERS:
      return grouped("tasks", `number ${AMONG}`, asked.numbers);
    case TASK_WINDOW.PERSON:
      return plans({
        by: PLAN_VIEWPORT.PERSON,
        userId: asked.userId,
        workspaceId: asked.workspaceId,
      });
    case TASK_WINDOW.ABOUT_AGENT:
      return plans({
        by: PLAN_VIEWPORT.ABOUT_AGENT,
        agentId: asked.agentId,
        workspaceId: asked.workspaceId,
      });
    case TASK_WINDOW.RECENT:
      return plans({ by: PLAN_VIEWPORT.RECENT, since: asked.since });
    case TASK_WINDOW.WORKSPACE:
      return plans({ by: PLAN_VIEWPORT.WORKSPACE, workspaceId: asked.workspaceId });
  }
}

function agentsRead(asked: AgentsAsked): IdsRead {
  if ("group" in asked) return grouped("agents", AGENTS_GROUPED[asked.group], asked.among);

  switch (asked.kind) {
    case AGENT_WINDOW.IDS:
      return grouped("agents", `id ${AMONG}`, asked.ids);
    case AGENT_WINDOW.WORKING_FOR_MEMBER:
      return agents({
        by: AGENT_VIEWPORT.WORKING_FOR,
        userId: asked.userId,
        workspaceId: asked.workspaceId,
      });
    case AGENT_WINDOW.WORKSPACE:
      return agents({
        by: asked.archived ? AGENT_VIEWPORT.WITH_ARCHIVED : AGENT_VIEWPORT.WORKSPACE,
        workspaceId: asked.workspaceId,
      });
  }
}

export function listedIdsNow(readNow: KeptReadNow): ListedIds {
  const ids = ({ sql, params }: IdsRead) => readNow(sql, params)?.map(({ id }) => String(id));

  return { tasks: (asked) => ids(tasksRead(asked)), agents: (asked) => ids(agentsRead(asked)) };
}

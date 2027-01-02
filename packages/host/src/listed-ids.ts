import type { EntityPool, StandingRows } from "@repo/sync";
import { AGENT, PLAN } from "./task-list-collections.js";
import type { AgentGroup, AgentWindow, TaskGroup, TaskWindow } from "./task-list-windows.js";

export interface GroupAsked<Group> {
  readonly group: Group;
  readonly among: readonly string[];
}

export type TasksAsked = TaskWindow | GroupAsked<TaskGroup>;

export type AgentsAsked = AgentWindow | GroupAsked<AgentGroup>;

export type NamedIds<Asked> = (asked: Asked) => readonly string[] | undefined;

export interface ListedIds {
  readonly tasks: NamedIds<TasksAsked>;
  readonly agents: NamedIds<AgentsAsked>;
}

function withUnlanded<Row extends object>(
  standing: StandingRows<Row> | undefined,
  named: () => readonly string[] | undefined,
): readonly string[] | undefined {
  if (standing?.onDisk !== true) return undefined;
  const stored = named();

  return stored === undefined
    ? undefined
    : [...stored, ...standing.unlanded(), ...standing.pending.keys()];
}

export function listedIdsOver(
  pool: Pick<EntityPool, "standing">,
  tables: () => ListedIds | undefined,
): ListedIds {
  return {
    tasks: (asked) => withUnlanded(pool.standing(PLAN), () => tables()?.tasks(asked)),
    agents: (asked) => withUnlanded(pool.standing(AGENT), () => tables()?.agents(asked)),
  };
}

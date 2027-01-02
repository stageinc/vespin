import { AGENT_KIND, type ListedAgent } from "@repo/features/agent-wire";
import { TASK_STATUS, type TaskSummary } from "@repo/features/task-wire";
import { QueryClient } from "@tanstack/react-query";
import { act, createElement } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { appStateStore } from "../app-state-slices.js";
import type { ActPortClient } from "../contract/index.js";
import { type ReadWindow, WINDOW_READ } from "../read-window.js";
import { taskListFollowing } from "../task-list-following.js";
import { AGENT_WINDOW, TASK_WINDOW } from "../task-list-windows.js";
import {
  AGENT_GROUP,
  type EntityReadPort,
  EntityReadProvider,
  entityReadsInMemory,
  HostDataProvider,
  TASK_GROUP,
  useEntityReads,
} from "./index.js";

const fromMessage = { agentId: "manager", chatId: "chat", how: "named" } as const;

function task(id: string, createdAt: number, fields: Partial<TaskSummary> = {}): TaskSummary {
  return {
    id,
    workspaceId: "w1",
    name: id,
    createdAt,
    updatedAt: createdAt,
    repository: null,
    status: TASK_STATUS.DONE,
    ...fields,
  };
}

const agent = (id: string, createdAt: number, fields: Partial<ListedAgent> = {}): ListedAgent =>
  // SAFETY: the windows and groups read only the fields these agents are given.
  ({ id, createdAt, taskId: null, workspaceId: "w1", ...fields }) as ListedAgent;

const TASKS = [
  task("open", 1, { status: TASK_STATUS.TODO, number: 7 }),
  task("child-old", 2, { parentTaskId: "open", ownerId: "dana" }),
  task("child-new", 3, { parentTaskId: "open", fromMessage }),
  task("pinned", 4, {
    pinnedAt: 1,
    manager: { agentId: "manager", name: "Mo", face: { character: "cat", color: "blue" } },
  }),
  task("elsewhere", 5, { workspaceId: "w2", status: TASK_STATUS.TODO }),
];

const AGENTS = [
  agent("second", 2, { taskId: "open", worksFor: ["dana"] }),
  agent("first", 1, { taskId: "open", startedByAgentId: "manager" }),
  agent("archived", 3, { taskId: "open", archivedAt: 9 }),
  agent("manager", 4, { kind: AGENT_KIND.MANAGER, fromMessage }),
];

let page: ReactTestRenderer | undefined;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(() => {
  act(() => page?.unmount());
  page = undefined;
});

function laid() {
  const following = taskListFollowing();
  following.write(1, { tasks: TASKS, taskAgents: AGENTS });

  return { following, reads: entityReadsInMemory(following.collections) };
}

function drawnBy<Read>(
  { following, reads }: ReturnType<typeof laid>,
  useRead: (port: EntityReadPort) => Read,
): () => Read {
  const drawn: Read[] = [];

  function Reader() {
    drawn.push(useRead(useEntityReads()));

    return null;
  }

  const props = {
    client: new QueryClient(),
    // SAFETY: these readers call nothing on the port.
    acts: {} as ActPortClient,
    follows: () => () => undefined,
    appState: appStateStore((tell) => tell()),
    taskList: following.collections,
  };

  act(() => {
    page = create(
      createElement(
        HostDataProvider,
        props,
        createElement(EntityReadProvider, { value: reads }, createElement(Reader)),
      ),
    );
  });

  return () => {
    const last = drawn.at(-1);

    if (last === undefined) throw new Error("Nothing was drawn.");

    return last;
  };
}

const idsOf = (read: ReadWindow<{ readonly id: string }>) =>
  read.status === WINDOW_READ.ROWS ? read.rows.map(({ id }) => id) : read.status;

const IN_W1 = { workspaceId: "w1" };

it("answers every window of tasks newest first, and of agents oldest first", () => {
  const drawn = drawnBy(laid(), ({ tasks, agents }) => ({
    unasked: idsOf(tasks.useWindow(undefined)),
    open: idsOf(tasks.useWindow({ kind: TASK_WINDOW.OPEN, ...IN_W1 })),
    ids: idsOf(tasks.useWindow({ kind: TASK_WINDOW.IDS, ids: ["open", "elsewhere", "gone"] })),
    numbers: idsOf(tasks.useWindow({ kind: TASK_WINDOW.NUMBERS, numbers: [7] })),
    person: idsOf(tasks.useWindow({ kind: TASK_WINDOW.PERSON, userId: "dana", ...IN_W1 })),
    about: idsOf(tasks.useWindow({ kind: TASK_WINDOW.ABOUT_AGENT, agentId: "manager", ...IN_W1 })),
    recent: idsOf(tasks.useWindow({ kind: TASK_WINDOW.RECENT, since: 4 })),
    workspace: idsOf(tasks.useWindow({ kind: TASK_WINDOW.WORKSPACE, ...IN_W1 })),
    agentIds: idsOf(agents.useWindow({ kind: AGENT_WINDOW.IDS, ids: ["second", "first"] })),
    worksFor: idsOf(
      agents.useWindow({ kind: AGENT_WINDOW.WORKING_FOR_MEMBER, userId: "dana", ...IN_W1 }),
    ),
    unarchived: idsOf(
      agents.useWindow({ kind: AGENT_WINDOW.WORKSPACE, archived: false, ...IN_W1 }),
    ),
  }));

  expect(drawn()).toEqual({
    unasked: WINDOW_READ.READING,
    open: ["pinned", "open"],
    ids: ["elsewhere", "open"],
    numbers: ["open"],
    person: ["child-old"],
    about: ["pinned"],
    recent: ["elsewhere", "pinned", "open"],
    workspace: ["pinned", "child-new", "child-old", "open"],
    agentIds: ["first", "second"],
    worksFor: ["second"],
    unarchived: ["first", "second", "manager"],
  });
});

it("answers every group, and rows by id", () => {
  const drawn = drawnBy(laid(), ({ tasks, agents }) => ({
    parent: idsOf(tasks.useGroups(TASK_GROUP.PARENT, ["open"])),
    workspace: idsOf(tasks.useGroups(TASK_GROUP.WORKSPACE, ["w2"])),
    asked: idsOf(tasks.useGroups(TASK_GROUP.MANAGER_ASKED, ["manager"])),
    onTask: idsOf(agents.useGroups(AGENT_GROUP.TASK, ["open"])),
    inWorkspace: idsOf(agents.useGroups(AGENT_GROUP.WORKSPACE, ["w1"])),
    managers: idsOf(agents.useGroups(AGENT_GROUP.WORKSPACE_MANAGERS, ["w1"])),
    started: idsOf(agents.useGroups(AGENT_GROUP.STARTER, ["manager"])),
    agentsAsked: idsOf(agents.useGroups(AGENT_GROUP.MANAGER_ASKED, ["manager"])),
    row: tasks.useRow("pinned")?.name,
    rows: agents.useRowsOf(["second", "gone", "first"]).map(({ id }) => id),
  }));

  expect(drawn()).toEqual({
    parent: ["child-new", "child-old"],
    workspace: ["elsewhere"],
    asked: ["child-new"],
    onTask: ["first", "second", "archived"],
    inWorkspace: ["first", "second", "manager"],
    managers: ["manager"],
    started: ["first"],
    agentsAsked: ["manager"],
    row: "pinned",
    rows: ["second", "first"],
  });
});

it("moves its windows, groups, rows and count with the list, and tells its listeners", () => {
  const list = laid();
  const { tasks } = list.reads;
  const count = tasks.openCount("w1");
  const heard = vi.fn<() => void>();
  const counted = vi.fn<() => void>();
  const stops = [tasks.listen(heard), count.listen(counted)];

  const drawn = drawnBy(list, (port) => ({
    open: idsOf(port.tasks.useWindow({ kind: TASK_WINDOW.OPEN, ...IN_W1 })),
    children: idsOf(port.tasks.useGroups(TASK_GROUP.PARENT, ["open"])),
    row: port.tasks.useRow("open")?.status,
  }));

  expect(count.read()).toBe(1);

  act(() =>
    list.following.write(2, {
      tasks: [task("open", 1), task("child-new", 3, { parentTaskId: "open" })],
      taskAgents: AGENTS,
    }),
  );

  expect(drawn()).toEqual({ open: [], children: ["child-new"], row: TASK_STATUS.DONE });
  expect([count.read(), tasks.row("pinned"), tasks.holdsAny()]).toEqual([0, undefined, true]);
  expect(
    tasks
      .inWorkspace("w1")
      .map(({ id }) => id)
      .toSorted(),
  ).toEqual(["child-new", "open"]);
  expect([heard.mock.calls.length, counted.mock.calls.length]).toEqual([1, 1]);

  for (const stop of stops) stop();
});

it("refuses a read outside its provider", () => {
  function Reader() {
    useEntityReads();

    return null;
  }

  vi.spyOn(console, "error").mockImplementation(() => undefined);

  expect(() => act(() => void create(createElement(Reader)))).toThrow(
    "outside `EntityReadProvider`",
  );
});

import assert from "node:assert/strict";
import { AGENT_KIND, AGENT_STATUS, type ListedAgent } from "@repo/features/agent-wire";
import {
  type ListedPullRequest,
  TASK_STATUS,
  type TaskStatus,
  type TaskSummary,
} from "@repo/features/task-wire";
import { expect, test } from "vitest";
import { taskListFollowing } from "./task-list-following.js";
import { askedRows, listenToGroups, rowKeysInGroup } from "./task-list-row-readers.js";
import {
  managerAskedForAgent,
  newestTaskFirst,
  parentOfTask,
  placeOfPullRequest,
  pullRequestPlace,
  starterOfAgent,
  TASK_WINDOW,
  taskWindowHolds,
  workspaceOfAgent,
  workspaceOfManager,
  workspaceOfTask,
} from "./task-list-windows.js";

function task(id: string, parentTaskId?: string, status?: TaskStatus): TaskSummary {
  return {
    id,
    workspaceId: "workspace",
    name: id,
    createdAt: 1,
    updatedAt: 1,
    repository: null,
    ...(parentTaskId !== undefined && { parentTaskId }),
    ...(status !== undefined && { status }),
  };
}

test("a group reader listening before the list is ready reads each move already filed", () => {
  const following = taskListFollowing();
  const { tasks } = following.collections;
  const told: { touched: string[]; underOne: string[]; underOther: string[] }[] = [];

  listenToGroups(tasks, parentOfTask, (touched) => {
    told.push({
      touched: [...touched].sort(),
      underOne: [...rowKeysInGroup(tasks, parentOfTask, "one")],
      underOther: [...rowKeysInGroup(tasks, parentOfTask, "other")],
    });
  });

  following.write(1, { tasks: [task("one"), task("other"), task("child", "one")] });
  following.write(2, { tasks: [task("one"), task("other"), task("child", "other")] });

  assert.deepEqual(told, [
    { touched: ["one"], underOne: ["child"], underOther: [] },
    { touched: ["one", "other"], underOne: [], underOther: ["child"] },
  ]);
});

test("a reader of asked rows hears only a row it read arriving or moving", () => {
  const following = taskListFollowing();
  const { tasks } = following.collections;

  const marks = askedRows(
    tasks,
    (change) => change.type !== "update" || change.previousValue?.status !== change.value.status,
  );

  const old = task("old", undefined, TASK_STATUS.DONE);
  let told = false;

  marks.listen(() => {
    told = true;
  });
  marks.read("shown");

  const heard = [
    [old],
    [old, task("shown")],
    [old, { ...task("shown"), name: "renamed" }],
    [old, task("shown", undefined, TASK_STATUS.DONE)],
  ].map((rows, at) => {
    told = false;
    following.write(at + 1, { tasks: rows });

    return told;
  });

  assert.deepEqual(heard, [false, true, false, true]);
});

test("a reader of asked rows that listens after a row it read moved is told at once", () => {
  const following = taskListFollowing();
  const { tasks } = following.collections;
  const marks = askedRows(tasks, (change) => change.type !== "update");

  following.write(1, { tasks: [] });
  marks.read("shown");
  following.write(2, { tasks: [task("shown")] });

  let told = false;

  marks.listen(() => {
    told = true;
  });

  assert.equal(told, true);
});

test("the recent window holds an open task of any age and a settled one touched since, whenever it was started", () => {
  const rows = [
    task("open"),
    { ...task("touched", undefined, TASK_STATUS.DONE), updatedAt: 10 },
    { ...task("older", undefined, TASK_STATUS.DONE), updatedAt: 9 },
  ];

  const held = rows.filter(taskWindowHolds({ kind: TASK_WINDOW.RECENT, since: 10 }));

  assert.deepEqual(
    held.map(({ id }) => id),
    ["open", "touched"],
  );
});

test("a workspace's task group, newest first, holds the workspace window's rows, ties by id", () => {
  const following = taskListFollowing();
  const { tasks } = following.collections;

  const at = (id: string, workspaceId: string, createdAt: number): TaskSummary => ({
    ...task(id),
    workspaceId,
    createdAt,
  });

  const rows = [
    at("b", "own", 2),
    at("B", "own", 2),
    at("a", "own", 2),
    at("child", "own", 3),
    at("elsewhere", "other", 4),
  ];

  following.write(1, { tasks: rows });

  const grouped = [...rowKeysInGroup(tasks, workspaceOfTask, "own")].flatMap(
    (key) => tasks.get(key) ?? [],
  );

  const windowed = rows.filter(
    taskWindowHolds({ kind: TASK_WINDOW.WORKSPACE, workspaceId: "own" }),
  );

  for (const held of [grouped, windowed]) {
    expect(held.toSorted(newestTaskFirst).map(({ id }) => id)).toEqual(["child", "b", "a", "B"]);
  }
});

test("an agent is grouped under who asked for it, and until archived under who started it, its workspace, and its workspace's Managers", () => {
  const coder: ListedAgent = {
    id: "coder",
    workspaceId: "own",
    taskId: null,
    title: "Coder",
    model: "model",
    effort: "medium",
    turnId: null,
    repository: null,
    status: AGENT_STATUS.COMPLETED,
    createdAt: 1,
    startedByAgentId: "starter",
    fromMessage: { agentId: "asker", chatId: "chat", how: "named" },
  };

  const manager = { ...coder, kind: AGENT_KIND.MANAGER };

  const groups = [coder, manager, { ...manager, taskId: "task" }, { ...manager, archivedAt: 2 }];

  expect(
    groups.map((agent) => [
      managerAskedForAgent(agent),
      starterOfAgent(agent),
      workspaceOfAgent(agent),
      workspaceOfManager(agent),
    ]),
  ).toEqual([
    ["asker", "starter", "own", undefined],
    ["asker", "starter", "own", "own"],
    ["asker", "starter", "own", undefined],
    ["asker", undefined, undefined, undefined],
  ]);
});

test("a pull request is placed by its repository, whatever its case, and its number", () => {
  const listed = (url: string) => {
    // SAFETY: the place is read from the pull request's address alone.
    const pullRequest = { url } as ListedPullRequest["pullRequest"];

    return placeOfPullRequest({ agentId: "coder", taskId: "task", pullRequest });
  };

  expect(listed("https://github.com/Acme/Web/pull/7")).toBe(pullRequestPlace("acme/web", 7));
  expect(listed("https://example.com/")).toBeUndefined();
});

import { describe, expect, it } from "vitest";

import type { Actor } from "@/domain/entity/actor";
import { DomainError } from "@/domain/entity/domainError";
import type { Task, TaskStatus } from "@/domain/entity/task";
import {
  taskAccept,
  taskCancel,
  taskGet,
  taskList,
  taskMoveToFront,
} from "./taskQueryUseCase";
import {
  type TaskTestState,
  taskTestDependenciesCreate,
  taskTestStateCreate,
} from "./taskTestDoubles";

const now = new Date("2026-12-30T03:00:00.000Z");

const owner: Actor = {
  id: "owner",
  name: "owner",
  email: "owner@example.com",
  tenantId: "t1",
  tenantName: "t1",
  isSuperAdmin: false,
  isOwner: true,
  permissions: [],
};

const requester: Actor = {
  ...owner,
  id: "requester",
  isOwner: false,
  permissions: ["task_request"],
};

const requesterWithView: Actor = {
  ...requester,
  permissions: ["task_request", "task_view"],
};

const viewer: Actor = {
  ...requester,
  id: "viewer",
  permissions: ["task_view"],
};

function taskOf(
  id: string,
  status: TaskStatus,
  position: number,
  organizationId = "org-own",
): Task {
  return {
    id,
    tenantId: "t1",
    employeeId: "emp-1",
    organizationId,
    taskTypeId: null,
    title: id,
    body: id,
    status,
    heldReason: null,
    position,
    sourceEmployeeChatMessageId: null,
    createdAt: now.toISOString(),
  };
}

function stateCreate(tasks: Task[]): TaskTestState {
  const state = taskTestStateCreate();
  state.tasks = tasks;
  state.workingOrganizations = { requester: ["org-own"], viewer: ["org-own"] };
  return state;
}

describe("task queries", () => {
  it("lists only the departments the actor can see, and every department for the Owner", async () => {
    const state = stateCreate([
      taskOf("own", "waiting", 1, "org-own"),
      taskOf("other", "waiting", 2, "org-other"),
    ]);
    const deps = taskTestDependenciesCreate(state, { now });

    const ownerList = await taskList(deps, owner, { limit: 20, offset: 0 });
    const memberList = await taskList(deps, requesterWithView, {
      limit: 20,
      offset: 0,
    });

    expect(ownerList.items.map((t) => t.id)).toEqual(["own", "other"]);
    expect(memberList.items.map((t) => t.id)).toEqual(["own"]);
    expect(memberList.total).toBe(1);
  });

  it("rejects an actor without task_view from listing and reading tasks", async () => {
    const state = stateCreate([taskOf("own", "waiting", 1, "org-own")]);
    const deps = taskTestDependenciesCreate(state, { now });

    await expect(
      taskList(deps, requester, { limit: 20, offset: 0 }),
    ).rejects.toMatchObject({ kind: "forbidden" });
    await expect(taskGet(deps, requester, "own")).rejects.toMatchObject({
      kind: "forbidden",
    });
  });

  it("rejects pages outside the allowed limit and offset", async () => {
    const deps = taskTestDependenciesCreate(stateCreate([]), { now });
    const cases = [
      { limit: 0, offset: 0 },
      { limit: 101, offset: 0 },
      { limit: 10, offset: -1 },
      { limit: 1.5, offset: 0 },
    ];
    const kinds: string[] = [];
    for (const page of cases) {
      try {
        await taskList(deps, owner, page);
        kinds.push("none");
      } catch (error) {
        kinds.push(error instanceof DomainError ? error.kind : "unexpected");
      }
    }
    expect(kinds).toEqual(["invalid", "invalid", "invalid", "invalid"]);
  });

  it("returns not_found for a task of another department the actor cannot see", async () => {
    const state = stateCreate([taskOf("other", "waiting", 1, "org-other")]);
    const deps = taskTestDependenciesCreate(state, { now });

    await expect(
      taskGet(deps, requesterWithView, "other"),
    ).rejects.toMatchObject({
      kind: "not_found",
    });
    await expect(taskGet(deps, owner, "other")).resolves.toMatchObject({
      id: "other",
    });
  });

  it("returns the task with employee, occupation, organization, and timing display fields", async () => {
    const state = stateCreate([taskOf("task-1", "working", 1)]);
    const task = state.tasks[0] as Task & Record<string, unknown>;
    Object.assign(task, {
      employeeName: "AI 花子",
      occupationName: "経理",
      organizationName: "製造",
      estimatedFinishAt: "2026-12-30T06:00:00.000Z",
      startedAt: "2026-12-30T03:30:00.000Z",
      estimatedMinutes: 150,
    });
    const deps = taskTestDependenciesCreate(state, { now });

    await expect(
      taskList(deps, owner, { limit: 20, offset: 0 }),
    ).resolves.toMatchObject({
      items: [expect.objectContaining(task)],
    });
    await expect(taskGet(deps, owner, "task-1")).resolves.toMatchObject(task);
  });

  it("cancels only tasks that have not finished, and needs task_request", async () => {
    const state = stateCreate([
      taskOf("waiting", "waiting", 1),
      taskOf("done", "completed", 2),
    ]);
    const deps = taskTestDependenciesCreate(state, { now });

    await expect(taskCancel(deps, viewer, "waiting")).rejects.toMatchObject({
      kind: "forbidden",
    });
    await expect(taskCancel(deps, requester, "done")).rejects.toMatchObject({
      kind: "invalid",
    });
    const canceled = await taskCancel(deps, requester, "waiting");

    expect(canceled.status).toBe("canceled");
    expect(state.tasks.find((t) => t.id === "waiting")?.status).toBe(
      "canceled",
    );
    expect(state.scheduleSaves.at(-1)).toEqual([]);
  });

  it("returns an already canceled task unchanged", async () => {
    const canceled = taskOf("canceled", "canceled", 1);
    const state = stateCreate([canceled]);
    const deps = taskTestDependenciesCreate(state, { now });

    await expect(taskCancel(deps, requester, canceled.id)).resolves.toEqual(
      canceled,
    );
  });

  it("moves a waiting task to the front and keeps it there when asked again", async () => {
    const state = stateCreate([
      taskOf("first", "working", 1),
      taskOf("second", "waiting", 2),
      taskOf("third", "waiting", 3),
    ]);
    const deps = taskTestDependenciesCreate(state, { now });

    const moved = await taskMoveToFront(deps, requester, "third");
    const again = await taskMoveToFront(deps, requester, "third");

    expect(moved.position).toBe(2);
    expect(again.position).toBe(2);
    const queue = state.tasks
      .filter((t) => ["working", "waiting"].includes(t.status))
      .sort((a, b) => a.position - b.position)
      .map((t) => t.id);
    expect(queue).toEqual(["first", "third", "second"]);
    expect(state.scheduleSaves).toEqual([
      [
        {
          taskId: "first",
          estimatedMinutes: 30,
          estimatedFinishAt: "2026-12-30T03:30:00.000Z",
        },
        {
          taskId: "third",
          estimatedMinutes: 30,
          estimatedFinishAt: "2026-12-30T04:00:00.000Z",
        },
        {
          taskId: "second",
          estimatedMinutes: 30,
          estimatedFinishAt: "2026-12-30T04:30:00.000Z",
        },
      ],
    ]);
  });

  it("moves an already-front waiting task before the queue when no task is working", async () => {
    const first = taskOf("first", "waiting", 0);
    const state = stateCreate([first, taskOf("second", "waiting", 1)]);
    const deps = taskTestDependenciesCreate(state, { now });

    const moved = await taskMoveToFront(deps, requester, first.id);

    expect(moved.position).toBe(-1);
    expect(state.tasks.find((task) => task.id === "first")).toMatchObject({
      position: -1,
      taskId: "first",
      estimatedMinutes: 30,
      estimatedFinishAt: "2026-12-30T03:30:00.000Z",
    });
    expect(state.tasks.find((task) => task.id === "second")).toMatchObject({
      position: 1,
      taskId: "second",
      estimatedMinutes: 30,
      estimatedFinishAt: "2026-12-30T04:00:00.000Z",
    });
    expect(state.scheduleSaves).toEqual([
      [
        {
          taskId: "first",
          estimatedMinutes: 30,
          estimatedFinishAt: "2026-12-30T03:30:00.000Z",
        },
        {
          taskId: "second",
          estimatedMinutes: 30,
          estimatedFinishAt: "2026-12-30T04:00:00.000Z",
        },
      ],
    ]);
  });

  it.each([
    {
      name: "the stored position is before the working task",
      movedPosition: 0,
      expectedPositions: [1, 2, 3, 4],
    },
    {
      name: "the stored position is after the working task",
      movedPosition: 3,
      expectedPositions: [1, 2, 3, 4],
    },
  ])(
    "keeps unique positions and puts the moved task next after working when $name",
    async ({ movedPosition, expectedPositions }) => {
      const state = stateCreate([
        taskOf("working", "working", 1),
        taskOf("moved", "waiting", movedPosition),
        taskOf("waiting-ahead", "waiting", 2),
        taskOf("waiting-behind", "waiting", 4),
      ]);
      const deps = taskTestDependenciesCreate(state, { now });

      await taskMoveToFront(deps, requester, "moved");

      const openTasks = state.tasks
        .filter((task) => ["working", "waiting"].includes(task.status))
        .sort((left, right) => left.position - right.position);
      expect(openTasks.map((task) => task.id)).toEqual([
        "working",
        "moved",
        "waiting-ahead",
        "waiting-behind",
      ]);
      expect(openTasks.map((task) => task.position)).toEqual(expectedPositions);
      expect(new Set(openTasks.map((task) => task.position)).size).toBe(
        openTasks.length,
      );
    },
  );

  it("returns the 1-based waiting rank for a task without a working task", async () => {
    const state = stateCreate([
      taskOf("waiting-before", "waiting", -1),
      taskOf("waiting-target", "waiting", 0),
      taskOf("waiting-other-employee", "waiting", -1, "org-own"),
    ]);
    state.tasks[2] = { ...state.tasks[2], employeeId: "emp-2" };
    const deps = taskTestDependenciesCreate(state, { now });

    await expect(taskGet(deps, owner, "waiting-target")).resolves.toMatchObject(
      {
        waitingOrder: 2,
      },
    );
  });

  it("accepts only a delivered task, and the accepted task becomes completed", async () => {
    const state = stateCreate([
      taskOf("waiting", "waiting", 1),
      taskOf("delivered", "delivered", 2),
    ]);
    const deps = taskTestDependenciesCreate(state, { now });

    await expect(taskAccept(deps, requester, "waiting")).rejects.toMatchObject({
      kind: "invalid",
    });
    const accepted = await taskAccept(deps, requester, "delivered");

    expect(accepted.status).toBe("completed");
  });

  it("returns an already completed task unchanged", async () => {
    const completed = taskOf("completed", "completed", 1);
    const state = stateCreate([completed]);
    const deps = taskTestDependenciesCreate(state, { now });

    await expect(taskAccept(deps, requester, completed.id)).resolves.toEqual(
      completed,
    );
  });

  it.each([
    {
      name: "move-to-front",
      initialStatus: "waiting" as const,
      concurrentStatus: "canceled" as const,
      run: (deps: ReturnType<typeof taskTestDependenciesCreate>) =>
        taskMoveToFront(deps, requester, "task-1"),
    },
    {
      name: "cancel",
      initialStatus: "waiting" as const,
      concurrentStatus: "completed" as const,
      run: (deps: ReturnType<typeof taskTestDependenciesCreate>) =>
        taskCancel(deps, requester, "task-1"),
    },
    {
      name: "accept",
      initialStatus: "delivered" as const,
      concurrentStatus: "canceled" as const,
      run: (deps: ReturnType<typeof taskTestDependenciesCreate>) =>
        taskAccept(deps, requester, "task-1"),
    },
  ])(
    "rejects $name when the task changes status between read and write",
    async ({ initialStatus, concurrentStatus, run }) => {
      const state = stateCreate([
        taskOf("task-1", initialStatus, 2),
        taskOf("task-2", "waiting", 1),
      ]);
      const deps = taskTestDependenciesCreate(state, {
        now,
        beforeTaskUpdate: () => {
          const task = state.tasks.find((item) => item.id === "task-1");
          if (task) task.status = concurrentStatus;
        },
      });

      await expect(run(deps)).rejects.toMatchObject({ kind: "invalid" });
      expect(state.tasks.find((task) => task.id === "task-1")?.status).toBe(
        concurrentStatus,
      );
    },
  );
});

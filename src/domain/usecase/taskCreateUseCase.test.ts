import { describe, expect, it } from "vitest";

import type { Actor } from "@/domain/entity/actor";
import { DomainError } from "@/domain/entity/domainError";
import type { EmployeeContract } from "@/domain/entity/employeeContract";
import type { PermissionCode } from "@/domain/entity/permissionScope";
import type { Task } from "@/domain/entity/task";
import { type TaskCreateInput, taskCreate } from "./taskCreateUseCase";
import {
  type TaskTestState,
  taskTestDependenciesCreate,
  taskTestStateCreate,
} from "./taskTestDoubles";

const now = new Date("2026-12-30T01:00:00.000Z");

function actorCreate(
  id: string,
  tenantId: string,
  options: { isOwner?: boolean; permissions?: PermissionCode[] } = {},
): Actor {
  return {
    id,
    name: id,
    email: `${id}@example.com`,
    tenantId,
    tenantName: tenantId,
    isSuperAdmin: false,
    isOwner: options.isOwner ?? false,
    permissions: options.permissions ?? [],
  };
}

function stateCreate(): TaskTestState {
  const state = taskTestStateCreate();
  state.organizations = [
    {
      id: "org-own",
      tenantId: "t1",
      name: "製造",
      code: "a",
      parentOrganizationId: null,
    },
    {
      id: "org-child",
      tenantId: "t1",
      name: "製造 2 課",
      code: "b",
      parentOrganizationId: "org-own",
    },
    {
      id: "org-other",
      tenantId: "t1",
      name: "営業",
      code: "c",
      parentOrganizationId: null,
    },
    {
      id: "org-foreign",
      tenantId: "t2",
      name: "他社",
      code: "d",
      parentOrganizationId: null,
    },
  ];
  state.employees = [
    {
      id: "emp-1",
      tenantId: "t1",
      name: "AI 1",
      occupationId: "occ-eng",
      createdAt: "2026-12-01T00:00:00.000Z",
    },
    {
      id: "emp-foreign",
      tenantId: "t2",
      name: "他社の AI",
      occupationId: "occ-eng",
      createdAt: "2026-12-01T00:00:00.000Z",
    },
  ];
  state.servedOrganizations = { "emp-1": ["org-own", "org-child"] };
  state.employeeContracts["emp-1"] = contractCreate("emp-1");
  state.occupationTaskTypes = { "occ-eng": ["tt-fix"] };
  state.taskTypeStandardMinutes = { "tt-fix": 45 };
  state.workingOrganizations = { member: ["org-own"] };
  return state;
}

function contractCreate(
  employeeId: string,
  endedAt: string | null = null,
): EmployeeContract {
  return {
    id: `contract-${employeeId}`,
    tenantId: "t1",
    employeeId,
    monthlySalaryYen: 110000,
    startedAt: "2026-12-01T00:00:00.000Z",
    endedAt,
  };
}

function inputCreate(
  actor: Actor,
  overrides: Partial<TaskCreateInput> = {},
): TaskCreateInput {
  return {
    tenantId: "t1",
    actor,
    employeeId: "emp-1",
    organizationId: "org-own",
    taskTypeId: "tt-fix",
    title: "不具合を直す",
    body: "一覧の並び順が逆になる不具合を直してください",
    sourceEmployeeChatMessageId: null,
    ...overrides,
  };
}

describe("taskCreate", () => {
  it("adds a waiting task at the end of the employee queue", async () => {
    const state = stateCreate();
    const deps = taskTestDependenciesCreate(state, {
      now,
      ids: ["task-1", "task-2"],
    });
    const owner = actorCreate("owner", "t1", { isOwner: true });

    const first = await taskCreate(deps, inputCreate(owner));
    const second = await taskCreate(
      deps,
      inputCreate(owner, { title: "次の仕事" }),
    );

    expect(first).toEqual<Task>({
      id: "task-1",
      tenantId: "t1",
      employeeId: "emp-1",
      organizationId: "org-own",
      taskTypeId: "tt-fix",
      title: "不具合を直す",
      body: "一覧の並び順が逆になる不具合を直してください",
      status: "waiting",
      heldReason: null,
      position: 1,
      sourceEmployeeChatMessageId: null,
      createdAt: now.toISOString(),
    });
    expect(second.position).toBe(2);
    expect(state.tasks.map((t) => t.id)).toEqual(["task-1", "task-2"]);
    expect(state.scheduleSaves.at(-1)).toEqual([
      {
        taskId: "task-1",
        estimatedMinutes: 45,
        estimatedFinishAt: "2026-12-30T01:45:00.000Z",
      },
      {
        taskId: "task-2",
        estimatedMinutes: 45,
        estimatedFinishAt: "2026-12-30T02:30:00.000Z",
      },
    ]);
  });

  it("wakes the employee runner of the employee once the task is saved", async () => {
    const state = stateCreate();
    const wakes: { tenantId: string; employeeId: string }[] = [];
    const deps = {
      ...taskTestDependenciesCreate(state, { now, ids: ["task-1"] }),
      employeeRunnerWaker: {
        wake: async (tenantId: string, employeeId: string) => {
          wakes.push({ tenantId, employeeId });
        },
      },
    };
    const owner = actorCreate("owner", "t1", { isOwner: true });

    await taskCreate(deps, inputCreate(owner));

    expect(state.tasks.map((task) => task.id)).toEqual(["task-1"]);
    expect(wakes).toEqual([{ tenantId: "t1", employeeId: "emp-1" }]);
  });

  it("accepts a member with task_request who can see the department", async () => {
    const state = stateCreate();
    const deps = taskTestDependenciesCreate(state, { now, ids: ["task-1"] });
    const member = actorCreate("member", "t1", {
      permissions: ["task_request"],
    });

    const task = await taskCreate(
      deps,
      inputCreate(member, { organizationId: "org-child" }),
    );

    expect(task.organizationId).toBe("org-child");
  });

  it("returns the same task for a chat message delivered twice", async () => {
    const state = stateCreate();
    const deps = taskTestDependenciesCreate(state, {
      now,
      ids: ["task-1", "task-2"],
    });
    const owner = actorCreate("owner", "t1", { isOwner: true });
    const input = inputCreate(owner, { sourceEmployeeChatMessageId: "msg-1" });

    const first = await taskCreate(deps, input);
    const second = await taskCreate(deps, input);

    expect(second.id).toBe(first.id);
    expect(state.tasks).toHaveLength(1);
  });

  it("rejects each invalid request with its error kind", async () => {
    const owner = actorCreate("owner", "t1", { isOwner: true });
    const viewer = actorCreate("viewer", "t1", { permissions: ["task_view"] });
    const hidden = actorCreate("hidden", "t1", {
      permissions: ["task_request"],
    });
    const cases: { name: string; input: TaskCreateInput; kind: string }[] = [
      {
        name: "viewer without task_request",
        input: inputCreate(viewer),
        kind: "forbidden",
      },
      {
        name: "other tenant in input",
        input: inputCreate(owner, { tenantId: "t2" }),
        kind: "not_found",
      },
      {
        name: "empty title",
        input: inputCreate(owner, { title: "  " }),
        kind: "invalid",
      },
      {
        name: "empty body",
        input: inputCreate(owner, { body: "" }),
        kind: "invalid",
      },
      {
        name: "over long title",
        input: inputCreate(owner, { title: "あ".repeat(201) }),
        kind: "invalid",
      },
      {
        name: "department the actor cannot see",
        input: inputCreate(hidden, { organizationId: "org-other" }),
        kind: "not_found",
      },
      {
        name: "employee of another company",
        input: inputCreate(owner, { employeeId: "emp-foreign" }),
        kind: "not_found",
      },
      {
        name: "department the employee does not serve",
        input: inputCreate(owner, { organizationId: "org-other" }),
        kind: "invalid",
      },
      {
        name: "task type outside the occupation",
        input: inputCreate(owner, { taskTypeId: "tt-other" }),
        kind: "invalid",
      },
    ];
    const results: string[] = [];
    for (const c of cases) {
      const state = stateCreate();
      const deps = taskTestDependenciesCreate(state, { now });
      try {
        await taskCreate(deps, c.input);
        results.push(`${c.name}: no error`);
      } catch (error) {
        results.push(
          `${c.name}: ${error instanceof DomainError ? error.kind : "unexpected"}`,
        );
      }
      expect(state.tasks, c.name).toHaveLength(0);
    }
    expect(results).toEqual(cases.map((c) => `${c.name}: ${c.kind}`));
  });

  it.each([
    {
      name: "ended before now",
      endedAt: "2026-12-30T00:59:59.999Z",
    },
    {
      name: "ended at now",
      endedAt: now.toISOString(),
    },
  ])("rejects a contract that has $name", async ({ endedAt }) => {
    const state = stateCreate();
    state.employeeContracts["emp-1"] = contractCreate("emp-1", endedAt);
    const deps = taskTestDependenciesCreate(state, { now });
    const owner = actorCreate("owner", "t1", { isOwner: true });

    await expect(taskCreate(deps, inputCreate(owner))).rejects.toMatchObject({
      kind: "invalid",
      message: "契約が終わった社員には仕事を頼めません",
    });
    expect(state.tasks).toHaveLength(0);
  });

  it("accepts a contract ending in the future", async () => {
    const state = stateCreate();
    state.employeeContracts["emp-1"] = contractCreate(
      "emp-1",
      "2026-12-30T01:00:00.001Z",
    );
    const deps = taskTestDependenciesCreate(state, { now, ids: ["task-1"] });
    const owner = actorCreate("owner", "t1", { isOwner: true });

    await expect(taskCreate(deps, inputCreate(owner))).resolves.toMatchObject({
      id: "task-1",
    });
  });

  it("returns an existing task before checking an ended contract", async () => {
    const state = stateCreate();
    state.employeeContracts["emp-1"] = contractCreate(
      "emp-1",
      "2026-12-30T00:59:59.999Z",
    );
    const existing = {
      id: "task-existing",
      tenantId: "t1",
      employeeId: "emp-1",
      organizationId: "org-own",
      taskTypeId: "tt-fix",
      title: "既存の仕事",
      body: "既存の内容",
      status: "waiting" as const,
      heldReason: null,
      position: 1,
      sourceEmployeeChatMessageId: "msg-ended",
      createdAt: now.toISOString(),
    };
    state.tasks.push(existing);
    const deps = taskTestDependenciesCreate(state, { now, ids: ["task-new"] });
    const owner = actorCreate("owner", "t1", { isOwner: true });

    await expect(
      taskCreate(
        deps,
        inputCreate(owner, { sourceEmployeeChatMessageId: "msg-ended" }),
      ),
    ).resolves.toEqual(existing);
    expect(state.tasks).toHaveLength(1);
  });
});

import { describe, expect, it } from "vitest";

import type { Actor } from "@/domain/entity/actor";
import { DomainError } from "@/domain/entity/domainError";
import type { Task } from "@/domain/entity/task";
import {
  type CustomerConsultationAnswerInput,
  customerConsultationAnswer,
  customerConsultationGet,
} from "./customerConsultationAnswerUseCase";
import {
  type TaskTestState,
  taskTestDependenciesCreate,
  taskTestStateCreate,
} from "./taskTestDoubles";

const askedAt = new Date("2026-12-30T01:00:00.000Z");
const answeredAt = new Date("2026-12-30T02:00:00.000Z");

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

function heldTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-held",
    tenantId: "t1",
    employeeId: "emp-1",
    organizationId: "org-own",
    taskTypeId: "tt-fix",
    title: "直す",
    body: "直してください",
    status: "held",
    heldReason: "customer_consultation",
    position: 3,
    sourceEmployeeChatMessageId: null,
    createdAt: askedAt.toISOString(),
    ...overrides,
  };
}

function stateCreate(task: Task): TaskTestState {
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
      id: "org-other",
      tenantId: "t1",
      name: "営業",
      code: "b",
      parentOrganizationId: null,
    },
  ];
  state.tasks = [
    task,
    {
      ...heldTask({
        id: "task-waiting",
        status: "waiting",
        heldReason: null,
        position: 1,
      }),
    },
  ];
  state.consultations = [
    {
      id: "consult-1",
      tenantId: "t1",
      taskId: task.id,
      question: "どちらの見た目にしますか",
      answer: null,
      createdAt: askedAt.toISOString(),
    },
  ];
  state.options = [
    {
      id: "opt-a",
      tenantId: "t1",
      customerConsultationId: "consult-1",
      label: "A",
      effect: "Aで直す",
    },
    {
      id: "opt-b",
      tenantId: "t1",
      customerConsultationId: "consult-1",
      label: "B",
      effect: "Bで直す",
    },
  ];
  state.workingOrganizations = { member: ["org-own"] };
  return state;
}

function inputCreate(
  actor: Actor,
  answer: CustomerConsultationAnswerInput["answer"],
): CustomerConsultationAnswerInput {
  return { tenantId: "t1", actor, customerConsultationId: "consult-1", answer };
}

const member: Actor = {
  ...owner,
  id: "member",
  isOwner: false,
  permissions: ["task_request"],
};

describe("customerConsultationAnswer", () => {
  it("resumes immediately after working work and schedules later waiting work after it", async () => {
    const working = heldTask({
      id: "task-working",
      status: "working",
      heldReason: null,
      position: 1,
      estimatedMinutes: 30,
      estimatedFinishAt: "2026-12-30T02:30:00.000Z",
    });
    const resumed = heldTask({ position: 4 });
    const state = stateCreate(resumed);
    state.tasks = [
      working,
      resumed,
      heldTask({
        id: "task-waiting-ahead",
        status: "waiting",
        heldReason: null,
        position: 2,
      }),
      heldTask({
        id: "task-waiting-behind",
        status: "waiting",
        heldReason: null,
        position: 3,
      }),
    ];
    const deps = taskTestDependenciesCreate(state, { now: answeredAt });

    const result = await customerConsultationAnswer(
      deps,
      inputCreate(owner, { kind: "option", optionId: "opt-a" }),
    );

    expect(result.task.position).toBe(2);
    expect(
      state.tasks
        .filter((task) => ["working", "waiting"].includes(task.status))
        .sort((left, right) => left.position - right.position)
        .map((task) => task.id),
    ).toEqual([
      "task-working",
      "task-held",
      "task-waiting-ahead",
      "task-waiting-behind",
    ]);
    expect(state.scheduleSaves.at(-1)).toEqual([
      {
        taskId: "task-working",
        estimatedMinutes: 30,
        estimatedFinishAt: "2026-12-30T02:30:00.000Z",
      },
      {
        taskId: "task-held",
        estimatedMinutes: 30,
        estimatedFinishAt: "2026-12-30T03:00:00.000Z",
      },
      {
        taskId: "task-waiting-ahead",
        estimatedMinutes: 30,
        estimatedFinishAt: "2026-12-30T03:30:00.000Z",
      },
      {
        taskId: "task-waiting-behind",
        estimatedMinutes: 30,
        estimatedFinishAt: "2026-12-30T04:00:00.000Z",
      },
    ]);
    const openTasks = state.tasks.filter((task) =>
      ["working", "waiting"].includes(task.status),
    );
    expect(new Set(openTasks.map((task) => task.position)).size).toBe(
      openTasks.length,
    );
  });

  it("records an option answer and puts the held task at the front of the queue", async () => {
    const state = stateCreate(heldTask());
    const deps = taskTestDependenciesCreate(state, { now: answeredAt });

    const result = await customerConsultationAnswer(
      deps,
      inputCreate(owner, { kind: "option", optionId: "opt-a" }),
    );

    expect(result.accepted).toBe(true);
    expect(result.consultation.answer).toEqual({
      kind: "option",
      optionId: "opt-a",
      answeredAt: answeredAt.toISOString(),
    });
    expect(result.task).toMatchObject({
      status: "waiting",
      heldReason: null,
      position: 0,
    });
    expect(state.tasks.find((t) => t.id === "task-held")).toMatchObject({
      status: "waiting",
      position: 0,
    });
    expect(state.scheduleSaves.at(-1)).toEqual([
      {
        taskId: "task-held",
        estimatedMinutes: 30,
        estimatedFinishAt: "2026-12-30T02:30:00.000Z",
      },
      {
        taskId: "task-waiting",
        estimatedMinutes: 30,
        estimatedFinishAt: "2026-12-30T03:00:00.000Z",
      },
    ]);
  });

  it.each([
    {
      name: "held task at the front with no working task",
      tasks: (held: Task) => [
        held,
        heldTask({
          id: "task-waiting",
          status: "waiting",
          heldReason: null,
          position: 1,
        }),
      ],
      expectedPosition: 0,
      expectedQueue: ["task-held", "task-waiting"],
    },
    {
      name: "held task before the working task",
      tasks: (held: Task) => [
        held,
        heldTask({
          id: "task-working",
          status: "working",
          heldReason: null,
          position: 1,
        }),
        heldTask({
          id: "task-waiting",
          status: "waiting",
          heldReason: null,
          position: 2,
        }),
      ],
      expectedPosition: 2,
      expectedQueue: ["task-working", "task-held", "task-waiting"],
    },
  ])(
    "stores a resumed consultation task as waiting next in the queue when $name",
    async ({ tasks, expectedPosition, expectedQueue }) => {
      const held = heldTask({ position: 0 });
      const state = stateCreate(held);
      state.tasks = tasks(held);
      const deps = taskTestDependenciesCreate(state, { now: answeredAt });

      const result = await customerConsultationAnswer(
        deps,
        inputCreate(owner, { kind: "text", text: "進めてください" }),
      );

      expect(result.task).toMatchObject({
        status: "waiting",
        heldReason: null,
        position: expectedPosition,
      });
      expect(state.tasks.find((task) => task.id === "task-held")).toMatchObject(
        {
          status: "waiting",
          heldReason: null,
          position: expectedPosition,
        },
      );
      expect(
        state.tasks
          .filter((task) => ["working", "waiting"].includes(task.status))
          .sort((left, right) => left.position - right.position)
          .map((task) => task.id),
      ).toEqual(expectedQueue);
      const openTasks = state.tasks.filter((task) =>
        ["working", "waiting"].includes(task.status),
      );
      expect(new Set(openTasks.map((task) => task.position)).size).toBe(
        openTasks.length,
      );
    },
  );

  it("keeps the first answer when a second one arrives later, from either screen or chat", async () => {
    const state = stateCreate(heldTask());
    const deps = taskTestDependenciesCreate(state, { now: answeredAt });
    await customerConsultationAnswer(
      deps,
      inputCreate(owner, { kind: "text", text: "画面から答えた" }),
    );

    const second = await customerConsultationAnswer(
      deps,
      inputCreate(member, { kind: "option", optionId: "opt-b" }),
    );

    expect(second.accepted).toBe(false);
    expect(second.consultation.answer).toEqual({
      kind: "text",
      text: "画面から答えた",
      answeredAt: answeredAt.toISOString(),
    });
    expect(state.consultations[0].answer?.kind).toBe("text");
  });

  it("leaves the task alone when it is not held by a customer consultation", async () => {
    const state = stateCreate(
      heldTask({ status: "held", heldReason: "operator_consultation" }),
    );
    const deps = taskTestDependenciesCreate(state, { now: answeredAt });

    const result = await customerConsultationAnswer(
      deps,
      inputCreate(owner, { kind: "text", text: "進めてください" }),
    );

    expect(result.task).toMatchObject({
      status: "held",
      heldReason: "operator_consultation",
    });
  });

  it("rejects each invalid request with its error kind", async () => {
    const outsider: Actor = {
      ...member,
      id: "outsider",
      permissions: ["task_request"],
    };
    const cases: {
      name: string;
      actor: Actor;
      input: CustomerConsultationAnswerInput;
      kind: string;
    }[] = [
      {
        name: "viewer without task_request",
        actor: { ...member, permissions: ["task_view"] },
        input: inputCreate(owner, { kind: "text", text: "はい" }),
        kind: "forbidden",
      },
      {
        name: "option not offered by the question",
        actor: owner,
        input: inputCreate(owner, { kind: "option", optionId: "opt-other" }),
        kind: "invalid",
      },
      {
        name: "empty text answer",
        actor: owner,
        input: inputCreate(owner, { kind: "text", text: "   " }),
        kind: "invalid",
      },
      {
        name: "consultation of another company",
        actor: owner,
        input: {
          ...inputCreate(owner, { kind: "text", text: "はい" }),
          tenantId: "t2",
        },
        kind: "not_found",
      },
      {
        name: "department the actor cannot see",
        actor: outsider,
        input: inputCreate(outsider, { kind: "text", text: "はい" }),
        kind: "not_found",
      },
    ];
    const results: string[] = [];
    for (const c of cases) {
      const state = stateCreate(heldTask());
      const deps = taskTestDependenciesCreate(state, { now: answeredAt });
      try {
        await customerConsultationAnswer(deps, { ...c.input, actor: c.actor });
        results.push(`${c.name}: no error`);
      } catch (error) {
        results.push(
          `${c.name}: ${error instanceof DomainError ? error.kind : "unexpected"}`,
        );
      }
      expect(state.consultations[0].answer, c.name).toBeNull();
    }
    expect(results).toEqual(cases.map((c) => `${c.name}: ${c.kind}`));
  });
});

describe("customerConsultationGet permission", () => {
  it("rejects an actor with neither task_view nor task_request", async () => {
    const state = stateCreate(heldTask());
    const deps = taskTestDependenciesCreate(state, { now: askedAt });
    const nothing: Actor = { ...member, permissions: [] };

    await expect(
      customerConsultationGet(deps, nothing, "consult-1"),
    ).rejects.toMatchObject({ kind: "forbidden" });
  });

  it("passes the permission gate for an actor with task_view or task_request", async () => {
    const state = stateCreate(heldTask());
    const deps = taskTestDependenciesCreate(state, { now: askedAt });
    const viewer: Actor = { ...member, permissions: ["task_view"] };
    const requester: Actor = { ...member, permissions: ["task_request"] };

    await expect(
      customerConsultationGet(deps, viewer, "missing"),
    ).rejects.toMatchObject({ kind: "not_found" });
    await expect(
      customerConsultationGet(deps, requester, "missing"),
    ).rejects.toMatchObject({ kind: "not_found" });
  });
});

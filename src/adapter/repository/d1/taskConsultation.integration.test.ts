import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Task, TaskStatus } from "@/domain/entity/task";
import { sharedTestHarness, type TestHarness } from "@/test/harness";
import { D1CustomerConsultationRepository } from "./d1CustomerConsultationRepository";
import { D1EmployeeRepository } from "./d1EmployeeRepository";
import { D1EmployeeRosterRepository } from "./d1EmployeeRosterRepository";
import { D1TaskRepository } from "./d1TaskRepository";

const createdAt = "2026-12-30T01:00:00.000Z";

function taskOf(id: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    tenantId: "tenant-a",
    employeeId: "employee-a",
    organizationId: "org-a",
    taskTypeId: null,
    title: id,
    body: `${id} の内容`,
    status: "waiting",
    heldReason: null,
    position: 1,
    sourceEmployeeChatMessageId: null,
    createdAt,
    ...overrides,
  };
}

describe("task and customer consultation D1 repositories", {
  timeout: 60000,
}, () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await sharedTestHarness();
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
    await harness.env.DB.batch([
      harness.env.DB.prepare(
        "INSERT INTO tenants (id, name, status, created_at) VALUES (?, ?, 'active', ?)",
      ).bind("tenant-a", "Tenant A", createdAt),
      harness.env.DB.prepare(
        "INSERT INTO tenants (id, name, status, created_at) VALUES (?, ?, 'active', ?)",
      ).bind("tenant-b", "Tenant B", createdAt),
      harness.env.DB.prepare(
        "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
      ).bind("occupation-a", "Occupation A", 140000, createdAt),
      harness.env.DB.prepare(
        "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
      ).bind("task-type-a", "occupation-a", "不具合を直す", createdAt),
      harness.env.DB.prepare(
        "INSERT INTO organizations (id, tenant_id, name, code, parent_organization_id, created_at) VALUES (?, ?, ?, ?, NULL, ?)",
      ).bind("org-a", "tenant-a", "製造", "a", createdAt),
      harness.env.DB.prepare(
        "INSERT INTO organizations (id, tenant_id, name, code, parent_organization_id, created_at) VALUES (?, ?, ?, ?, NULL, ?)",
      ).bind("org-b", "tenant-a", "営業", "b", createdAt),
      harness.env.DB.prepare(
        "INSERT INTO employees (id, tenant_id, occupation_id, name, photo_key, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(
        "employee-a",
        "tenant-a",
        "occupation-a",
        "AI 1",
        "tenants/tenant-a/employees/employee-a/photo",
        createdAt,
      ),
      harness.env.DB.prepare(
        "INSERT INTO employee_organizations (id, tenant_id, employee_id, organization_id) VALUES (?, ?, ?, ?)",
      ).bind("eo-a", "tenant-a", "employee-a", "org-a"),
    ]);
  }, 60000);

  it("allows one working task per employee and keeps waiting tasks beside it", async () => {
    const tasks = new D1TaskRepository(harness.env.DB);
    await tasks.create(taskOf("task-1", { status: "working" }));
    await tasks.create(taskOf("task-2", { position: 2 }));

    await expect(
      tasks.create(taskOf("task-3", { status: "working", position: 3 })),
    ).rejects.toThrow();
    await expect(tasks.findById("tenant-a", "task-2")).resolves.toMatchObject({
      status: "waiting",
      body: "task-2 の内容",
    });
  });

  it("returns false and leaves the row unchanged when the expected status is stale", async () => {
    const tasks = new D1TaskRepository(harness.env.DB);
    await tasks.create(taskOf("task-1"));
    await harness.env.DB.prepare(
      "UPDATE tasks SET status = ? WHERE tenant_id = ? AND id = ?",
    )
      .bind("canceled", "tenant-a", "task-1")
      .run();

    const conditionalTasks = tasks as unknown as {
      update(task: Task, expectedStatus: TaskStatus): Promise<boolean>;
      findById(tenantId: string, id: string): Promise<Task | null>;
    };
    const updated = await conditionalTasks.update(
      taskOf("task-1", { status: "completed" }),
      "waiting",
    );

    expect(updated).toBe(false);
    await expect(
      conditionalTasks.findById("tenant-a", "task-1"),
    ).resolves.toMatchObject({
      status: "canceled",
    });
  });

  it("reads the open queue, resolves standard minutes, and persists task schedules", async () => {
    const tasks = new D1TaskRepository(harness.env.DB) as D1TaskRepository & {
      openQueue(
        tenantId: string,
        employeeId: string,
      ): Promise<
        Array<
          Task & {
            estimatedMinutes: number | null;
            estimatedFinishAt: string | null;
            startedAt: string | null;
          }
        >
      >;
      saveSchedules(
        tenantId: string,
        schedules: Array<{
          taskId: string;
          estimatedMinutes: number;
          estimatedFinishAt: string | null;
        }>,
      ): Promise<void>;
      taskTypeStandardMinutes(taskTypeId: string): Promise<number | null>;
    };
    await tasks.create(
      taskOf("task-working", { status: "working", position: 1 }),
    );
    await tasks.create(taskOf("task-waiting", { position: 2 }));
    await tasks.create(
      taskOf("task-held", {
        status: "held",
        heldReason: "customer_consultation",
        position: 3,
      }),
    );

    await expect(
      tasks.openQueue("tenant-a", "employee-a"),
    ).resolves.toMatchObject([
      { id: "task-working" },
      { id: "task-waiting" },
      { id: "task-held" },
    ]);
    await expect(tasks.taskTypeStandardMinutes("task-type-a")).resolves.toBe(
      30,
    );
    await tasks.saveSchedules("tenant-a", [
      {
        taskId: "task-waiting",
        estimatedMinutes: 45,
        estimatedFinishAt: "2026-12-30T01:45:00.000Z",
      },
    ]);
    await expect(
      tasks.findById("tenant-a", "task-waiting"),
    ).resolves.toMatchObject({
      estimatedMinutes: 45,
      estimatedFinishAt: "2026-12-30T01:45:00.000Z",
    });
  });

  it("resolves when saving an empty task schedule queue", async () => {
    const tasks = new D1TaskRepository(harness.env.DB) as D1TaskRepository & {
      saveSchedules(
        tenantId: string,
        schedules: Array<{
          taskId: string;
          estimatedMinutes: number;
          estimatedFinishAt: string | null;
        }>,
      ): Promise<void>;
    };

    await expect(tasks.saveSchedules("tenant-a", [])).resolves.toBeUndefined();
  });

  it("returns the first task for a chat message delivered twice", async () => {
    const tasks = new D1TaskRepository(harness.env.DB);
    const first = await tasks.create(
      taskOf("task-1", { sourceEmployeeChatMessageId: "msg-1" }),
    );
    const second = await tasks.create(
      taskOf("task-2", { sourceEmployeeChatMessageId: "msg-1", position: 2 }),
    );

    expect(second.id).toBe(first.id);
    await expect(
      tasks.list({
        tenantId: "tenant-a",
        organizationIds: null,
        limit: 10,
        offset: 0,
      }),
    ).resolves.toMatchObject({ total: 1 });
  });

  it("scopes task lists to the departments given and to the company", async () => {
    const tasks = new D1TaskRepository(harness.env.DB);
    await tasks.create(taskOf("task-1"));
    await tasks.create(
      taskOf("task-2", { organizationId: "org-b", position: 2 }),
    );

    await expect(
      tasks.list({
        tenantId: "tenant-a",
        organizationIds: ["org-a"],
        limit: 10,
        offset: 0,
      }),
    ).resolves.toMatchObject({ total: 1, items: [{ id: "task-1" }] });
    await expect(
      tasks.list({
        tenantId: "tenant-b",
        organizationIds: null,
        limit: 10,
        offset: 0,
      }),
    ).resolves.toMatchObject({ total: 0, items: [] });
  });

  it("stores exactly one answer per consultation, the first one that arrives", async () => {
    const tasks = new D1TaskRepository(harness.env.DB);
    await tasks.create(
      taskOf("task-1", { status: "held", heldReason: "customer_consultation" }),
    );
    await harness.env.DB.batch([
      harness.env.DB.prepare(
        "INSERT INTO customer_consultations (id, tenant_id, task_id, question, created_at) VALUES (?, ?, ?, ?, ?)",
      ).bind("consult-1", "tenant-a", "task-1", "どちらにしますか", createdAt),
      harness.env.DB.prepare(
        "INSERT INTO customer_consultation_options (id, tenant_id, customer_consultation_id, label, effect) VALUES (?, ?, ?, ?, ?)",
      ).bind("option-a", "tenant-a", "consult-1", "A", "Aで直す"),
    ]);
    const consultations = new D1CustomerConsultationRepository(harness.env.DB);

    const first = await consultations.recordAnswerIfUnanswered(
      "tenant-a",
      "consult-1",
      {
        kind: "option",
        optionId: "option-a",
        answeredAt: createdAt,
      },
    );
    const second = await consultations.recordAnswerIfUnanswered(
      "tenant-a",
      "consult-1",
      {
        kind: "text",
        text: "後から届いた答え",
        answeredAt: createdAt,
      },
    );
    const other = await consultations.recordAnswerIfUnanswered(
      "tenant-b",
      "consult-1",
      {
        kind: "text",
        text: "他社から",
        answeredAt: createdAt,
      },
    );
    const detail = await consultations.findById("tenant-a", "consult-1");

    expect([first, second, other]).toEqual([true, false, false]);
    expect(detail?.consultation.answer).toEqual({
      kind: "option",
      optionId: "option-a",
      answeredAt: createdAt,
    });
    expect(detail?.options.map((o) => o.id)).toEqual(["option-a"]);
  });

  it("reads the employee's departments and occupation task types", async () => {
    await harness.env.DB.prepare(
      "INSERT INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind("contract-a", "tenant-a", "employee-a", 140000, createdAt, null)
      .run();

    const employees = new D1EmployeeRepository(harness.env.DB);
    const employeeRoster = new D1EmployeeRosterRepository(harness.env.DB);
    const entry = await employeeRoster.findEntry("tenant-a", "employee-a");

    expect(entry?.organizationIds).toEqual(["org-a"]);
    await expect(
      employees.occupationTaskTypeIds(entry?.employee.occupationId ?? ""),
    ).resolves.toEqual(["task-type-a"]);
    await expect(
      employeeRoster.findEntry("tenant-b", "employee-a"),
    ).resolves.toBeNull();
  });

  it("round-trips task timing fields and joins the employee, occupation, and organization names", async () => {
    await harness.env.DB.prepare(
      "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, body, status, held_reason, position, source_chat_message_id, created_at, estimated_minutes, estimated_finish_at, started_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?, ?, ?)",
    )
      .bind(
        "task-timing",
        "tenant-a",
        "employee-a",
        "org-a",
        "task-type-a",
        "期限付き",
        "内容",
        "working",
        1,
        createdAt,
        90,
        "2026-12-30T06:00:00.000Z",
        "2026-12-30T04:30:00.000Z",
      )
      .run();

    const tasks = new D1TaskRepository(harness.env.DB);
    await expect(
      tasks.findById("tenant-a", "task-timing"),
    ).resolves.toMatchObject({
      employeeName: "AI 1",
      occupationName: "Occupation A",
      employeePhotoKey: "tenants/tenant-a/employees/employee-a/photo",
      organizationName: "製造",
      estimatedMinutes: 90,
      estimatedFinishAt: "2026-12-30T06:00:00.000Z",
      startedAt: "2026-12-30T04:30:00.000Z",
    });
  });

  it("returns the unanswered consultation id for task lists and details only", async () => {
    const tasks = new D1TaskRepository(harness.env.DB);
    await tasks.create(taskOf("task-open"));
    await tasks.create(taskOf("task-answered", { position: 2 }));
    await tasks.create(taskOf("task-none", { position: 3 }));
    await harness.env.DB.batch([
      harness.env.DB.prepare(
        "INSERT INTO customer_consultations (id, tenant_id, task_id, question, created_at) VALUES (?, ?, ?, ?, ?), (?, ?, ?, ?, ?)",
      ).bind(
        "consult-open",
        "tenant-a",
        "task-open",
        "未回答",
        createdAt,
        "consult-answered",
        "tenant-a",
        "task-answered",
        "回答済み",
        createdAt,
      ),
      harness.env.DB.prepare(
        "UPDATE customer_consultations SET answered_at = ? WHERE id = ?",
      ).bind(createdAt, "consult-answered"),
    ]);

    const list = await tasks.list({
      tenantId: "tenant-a",
      organizationIds: null,
      limit: 10,
      offset: 0,
    });
    expect(
      list.items.map((task) => [task.id, task.openCustomerConsultationId]),
    ).toEqual([
      ["task-open", "consult-open"],
      ["task-answered", null],
      ["task-none", null],
    ]);
    await expect(
      tasks.findById("tenant-a", "task-open"),
    ).resolves.toMatchObject({ openCustomerConsultationId: "consult-open" });
    await expect(
      tasks.findById("tenant-a", "task-answered"),
    ).resolves.toMatchObject({ openCustomerConsultationId: null });
    await expect(
      tasks.findById("tenant-a", "task-none"),
    ).resolves.toMatchObject({ openCustomerConsultationId: null });
  });

  it("counts only unanswered consultations in the requested tenant and organizations", async () => {
    const tasks = new D1TaskRepository(harness.env.DB);
    await tasks.create(
      taskOf("task-open", {
        status: "held",
        heldReason: "customer_consultation",
      }),
    );
    await tasks.create(
      taskOf("task-hidden", {
        organizationId: "org-b",
        status: "held",
        heldReason: "customer_consultation",
      }),
    );
    await harness.env.DB.batch([
      harness.env.DB.prepare(
        "INSERT INTO customer_consultations (id, tenant_id, task_id, question, created_at) VALUES (?, ?, ?, ?, ?), (?, ?, ?, ?, ?)",
      ).bind(
        "consult-open",
        "tenant-a",
        "task-open",
        "未回答",
        createdAt,
        "consult-hidden",
        "tenant-a",
        "task-hidden",
        "未回答",
        createdAt,
      ),
    ]);

    const consultations = new D1CustomerConsultationRepository(
      harness.env.DB,
    ) as D1CustomerConsultationRepository & {
      countOpen(input: {
        tenantId: string;
        organizationIds: string[] | null;
      }): Promise<number>;
    };
    await expect(
      consultations.countOpen({
        tenantId: "tenant-a",
        organizationIds: ["org-a"],
      }),
    ).resolves.toBe(1);
  });
});

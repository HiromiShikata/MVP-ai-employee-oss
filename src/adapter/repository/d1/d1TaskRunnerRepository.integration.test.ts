import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Task } from "@/domain/entity/task";
import { createTestHarness, type TestHarness } from "@/test/harness";
import { D1TaskRunnerRepository } from "./d1TaskRunnerRepository";

const tenantId = "tenant-runner";
const employeeId = "employee-runner";
const createdAt = "2027-01-05T00:00:00.000Z";

describe("D1 task runner repository", { timeout: 60000 }, () => {
  let harness: TestHarness;
  let repository: D1TaskRunnerRepository;

  beforeAll(async () => {
    harness = await createTestHarness();
    repository = new D1TaskRunnerRepository(harness.env.DB);
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
    const db = harness.env.DB;
    await db
      .prepare("INSERT INTO tenants (id, name, created_at) VALUES (?, ?, ?)")
      .bind(tenantId, "Runner tenant", createdAt)
      .run();
    await db
      .prepare(
        "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind("occupation-runner", "Runner occupation", 140000, createdAt)
      .run();
    await db
      .prepare(
        "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind(
        "task-type-runner",
        "occupation-runner",
        "Runner task type",
        createdAt,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO organizations (id, tenant_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind("org-runner", tenantId, "Runner org", "runner", createdAt)
      .run();
    await db
      .prepare(
        "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(
        employeeId,
        tenantId,
        "occupation-runner",
        "Runner employee",
        createdAt,
      )
      .run();
    for (const [id, position] of [
      ["task-first", 1],
      ["task-second", 2],
    ] as const) {
      await db
        .prepare(
          "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, status, position, created_at, body, operator_guided) VALUES (?, ?, ?, ?, ?, ?, 'waiting', ?, ?, ?, 0)",
        )
        .bind(
          id,
          tenantId,
          employeeId,
          "org-runner",
          "task-type-runner",
          `title ${id}`,
          position,
          createdAt,
          `body ${id}`,
        )
        .run();
    }
  }, 60000);

  afterAll(async () => {
    await harness.close();
  });

  async function taskOrThrow(taskId: string): Promise<Task> {
    const task = await repository.findTask(tenantId, taskId);
    if (!task) {
      throw new Error(`task not found in test: ${taskId}`);
    }
    return task;
  }

  it("maps a stored row to the Task entity with camel-case fields", async () => {
    const task = await taskOrThrow("task-first");
    expect(task).toMatchObject({
      id: "task-first",
      tenantId,
      employeeId,
      organizationId: "org-runner",
      taskTypeId: "task-type-runner",
      title: "title task-first",
      body: "body task-first",
      status: "waiting",
      heldReason: null,
      operatorGuided: false,
      position: 1,
      startedAt: null,
    });
  });

  it("claims a waiting task once and reports false for a second claim of the same stale task", async () => {
    const waiting = await taskOrThrow("task-first");
    const working: Task = {
      ...waiting,
      status: "working",
      startedAt: createdAt,
    };
    expect(await repository.claimWaitingTask(working)).toBe(true);
    expect((await taskOrThrow("task-first")).status).toBe("working");
    expect(await repository.claimWaitingTask(working)).toBe(false);
  });

  it("reports false when the employee already has another working task, and leaves the second task waiting", async () => {
    const first = await taskOrThrow("task-first");
    const second = await taskOrThrow("task-second");
    expect(
      await repository.claimWaitingTask({
        ...first,
        status: "working",
        startedAt: createdAt,
      }),
    ).toBe(true);
    expect(
      await repository.claimWaitingTask({
        ...second,
        status: "working",
        startedAt: createdAt,
      }),
    ).toBe(false);
    expect((await taskOrThrow("task-second")).status).toBe("waiting");
    expect((await repository.findWorkingTask(tenantId, employeeId))?.id).toBe(
      "task-first",
    );
  });

  it("lists only the waiting tasks of the employee in position order", async () => {
    const first = await taskOrThrow("task-first");
    await repository.claimWaitingTask({
      ...first,
      status: "working",
      startedAt: createdAt,
    });
    expect(
      (await repository.listWaitingTasks(tenantId, employeeId)).map(
        (task) => task.id,
      ),
    ).toEqual(["task-second"]);
  });

  it("lists each employee once while it has a waiting task, and no employee after every task is delivered", async () => {
    expect(await repository.listEmployeesWithUnfinishedWork()).toEqual([
      { tenantId, employeeId },
    ]);
    await harness.env.DB.prepare(
      "UPDATE tasks SET status = 'delivered' WHERE tenant_id = ?",
    )
      .bind(tenantId)
      .run();
    expect(await repository.listEmployeesWithUnfinishedWork()).toEqual([]);
  });

  it("stores an operator consultation, records the answer, and keeps a customer question with its options", async () => {
    await repository.insertOperatorConsultation(
      {
        id: "consultation-runner",
        tenantId,
        taskId: "task-first",
        reason: "decisionNeeded",
        status: "open",
        createdAt,
      },
      {
        id: "consultation-message-runner",
        tenantId,
        operatorConsultationId: "consultation-runner",
        author: "employee",
        body: "お客様に確かめてください",
        createdAt,
      },
    );
    const opened = await repository.findOperatorConsultation(
      "consultation-runner",
    );
    expect(opened).toMatchObject({
      id: "consultation-runner",
      tenantId,
      taskId: "task-first",
      reason: "decisionNeeded",
      status: "open",
    });
    if (!opened) {
      throw new Error("consultation not found in test");
    }
    await repository.saveOperatorConsultation({
      ...opened,
      status: "answered",
    });
    expect(
      await repository.findOperatorConsultation("consultation-runner"),
    ).toMatchObject({ status: "answered" });
    await repository.insertOperatorConsultationMessage({
      id: "consultation-answer-runner",
      tenantId,
      operatorConsultationId: "consultation-runner",
      author: "operator",
      body: "一覧の画面を直す",
      createdAt,
    });
    await repository.insertCustomerConsultation(
      {
        id: "customer-consultation-runner",
        tenantId,
        taskId: "task-first",
        operatorConsultationId: "consultation-runner",
        body: "どちらの画面ですか",
        status: "open",
        createdAt,
      },
      [
        {
          id: "customer-option-runner-1",
          tenantId,
          customerConsultationId: "customer-consultation-runner",
          position: 1,
          label: "一覧",
          consequence: "一覧を直します",
        },
        {
          id: "customer-option-runner-2",
          tenantId,
          customerConsultationId: "customer-consultation-runner",
          position: 2,
          label: "詳細",
          consequence: "詳細を直します",
        },
      ],
    );
    const stored = await harness.env.DB.prepare(
      "SELECT question, status, operator_consultation_id AS operatorConsultationId FROM customer_consultations WHERE id = ?",
    )
      .bind("customer-consultation-runner")
      .first<{
        question: string;
        status: string;
        operatorConsultationId: string;
      }>();
    expect(stored).toEqual({
      question: "どちらの画面ですか",
      status: "open",
      operatorConsultationId: "consultation-runner",
    });
    const options = await harness.env.DB.prepare(
      "SELECT position, label, effect AS consequence FROM customer_consultation_options WHERE customer_consultation_id = ? ORDER BY position",
    )
      .bind("customer-consultation-runner")
      .all<{ position: number; label: string; consequence: string }>();
    expect(options.results).toEqual([
      { position: 1, label: "一覧", consequence: "一覧を直します" },
      { position: 2, label: "詳細", consequence: "詳細を直します" },
    ]);
  });

  it("saves a company budget, sums its planning and step AI costs for the benefit list, and stores the operator notice once", async () => {
    await repository.saveTenantBenefit(
      {
        tenantId,
        monthlyCapYen: 72000,
        benefitProgram: "venueHalfMonthly",
        startMonth: "2027-01",
        endMonth: "2027-03",
      },
      10,
    );
    expect(await repository.findTenantBudget(tenantId)).toEqual({
      tenantId,
      monthlyCapYen: 72000,
      benefitProgram: "venueHalfMonthly",
      startMonth: "2027-01",
      endMonth: "2027-03",
      benefitEmployeeId: null,
    });
    await repository.saveTenantBenefit(
      {
        tenantId,
        monthlyCapYen: 70000,
        benefitProgram: "venueHalfMonthly",
        startMonth: "2027-01",
        endMonth: "2027-03",
      },
      10,
    );
    expect(await repository.findTenantBudget(tenantId)).toMatchObject({
      monthlyCapYen: 70000,
    });
    await repository.insertPlanningAiUsage({
      id: "planning-usage-runner",
      tenantId,
      taskId: "task-first",
      model: "gpt-6-luna",
      inputTokens: 1,
      outputTokens: 1,
      costYen: 7,
      createdAt,
    });
    expect(
      await repository.listBenefitTenantCosts(
        new Date("2027-02-01T00:00:00.000Z"),
      ),
    ).toMatchObject([
      {
        tenantId,
        benefitEmployeeId: null,
        contracts: [],
        costYen: 7,
        elapsedMonths: 2,
      },
    ]);
    await repository.insertOperatorNotice({
      id: "notice-first",
      kind: "benefitDeficitReached",
      body: "first",
      createdAt,
    });
    await repository.insertOperatorNotice({
      id: "notice-second",
      kind: "benefitDeficitReached",
      body: "second",
      createdAt,
    });
    expect(
      await repository.findOperatorNotice("benefitDeficitReached"),
    ).toMatchObject({ id: "notice-first", body: "first" });
  });

  it("lists every contract of a benefit company with its salary and dates, and the contracted employees with their names", async () => {
    const db = harness.env.DB;
    await db
      .prepare(
        "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(
        "employee-second",
        tenantId,
        "occupation-runner",
        "Second employee",
        createdAt,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(
        "contract-runner",
        tenantId,
        employeeId,
        120000,
        "2026-12-01T00:00:00.000Z",
        null,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(
        "contract-second",
        tenantId,
        "employee-second",
        300000,
        "2027-01-10T00:00:00.000Z",
        "2027-02-28T15:00:00.000Z",
      )
      .run();
    await repository.saveTenantBenefit(
      {
        tenantId,
        monthlyCapYen: 72000,
        benefitProgram: "venueHalfMonthly",
        startMonth: "2027-01",
        endMonth: "2027-03",
        benefitEmployeeId: employeeId,
      },
      10,
    );
    expect(await repository.findTenantBudget(tenantId)).toMatchObject({
      benefitEmployeeId: employeeId,
    });
    expect(
      await repository.listBenefitTenantCosts(
        new Date("2027-02-05T00:00:00.000Z"),
      ),
    ).toMatchObject([
      {
        tenantId,
        startMonth: "2027-01",
        endMonth: "2027-03",
        benefitEmployeeId: employeeId,
        elapsedMonths: 2,
        contracts: [
          {
            employeeId,
            monthlySalaryYen: 120000,
            startedAt: "2026-12-01T00:00:00.000Z",
            endedAt: null,
          },
          {
            employeeId: "employee-second",
            monthlySalaryYen: 300000,
            startedAt: "2027-01-10T00:00:00.000Z",
            endedAt: "2027-02-28T15:00:00.000Z",
          },
        ],
      },
    ]);
    expect(await repository.listContractedEmployees(tenantId)).toEqual([
      { id: employeeId, name: "Runner employee" },
    ]);
  });

  it("lists the stored invoices of a benefit company with the Japan month each was issued in", async () => {
    await repository.saveTenantBenefit(
      {
        tenantId,
        monthlyCapYen: 72000,
        benefitProgram: "venueHalfMonthly",
        startMonth: "2027-01",
        endMonth: "2027-03",
        benefitEmployeeId: null,
      },
      10,
    );
    await harness.env.DB.prepare(
      "INSERT INTO employee_contract_invoices (id, tenant_id, employee_id, amount_yen, status, issued_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(
        "invoice-runner",
        tenantId,
        employeeId,
        120000,
        "unpaid",
        "2027-01-31T15:30:00.000Z",
      )
      .run();
    expect(
      await repository.listBenefitTenantCosts(
        new Date("2027-02-05T00:00:00.000Z"),
      ),
    ).toMatchObject([
      {
        tenantId,
        invoices: [{ employeeId, month: "2027-02", amountYen: 120000 }],
      },
    ]);
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestHarness, type TestHarness } from "@/test/harness";
import { D1EmployeeRosterRepository } from "./d1EmployeeRosterRepository";
import { D1TaskRunnerRepository } from "./d1TaskRunnerRepository";

const tenantId = "tenant-roster";
const createdAt = "2027-01-05T00:00:00.000Z";

const deletionCases = [
  { name: "with-planning-usage", taskId: "task-with-usage", hasUsage: true },
  {
    name: "without-planning-usage",
    taskId: "task-without-usage",
    hasUsage: false,
  },
] as const;

describe("D1 employee roster repository", { timeout: 60000 }, () => {
  let harness: TestHarness;
  let repository: D1EmployeeRosterRepository;
  let taskRunnerRepository: D1TaskRunnerRepository;

  beforeAll(async () => {
    harness = await createTestHarness();
    repository = new D1EmployeeRosterRepository(harness.env.DB);
    taskRunnerRepository = new D1TaskRunnerRepository(harness.env.DB);
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
    const db = harness.env.DB;
    await db
      .prepare("INSERT INTO tenants (id, name, created_at) VALUES (?, ?, ?)")
      .bind(tenantId, "Roster tenant", createdAt)
      .run();
    await db
      .prepare(
        "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind("occupation-roster", "Roster occupation", 120000, createdAt)
      .run();
    await db
      .prepare(
        "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind(
        "task-type-roster",
        "occupation-roster",
        "Roster task type",
        createdAt,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind("occupation-empty", "Empty occupation", 110000, createdAt)
      .run();
    await db
      .prepare(
        "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind(
        "task-type-roster-later",
        "occupation-roster",
        "Roster later task type",
        createdAt,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO task_type_checks (id, task_type_id, name, position) VALUES (?, ?, ?, ?)",
      )
      .bind("check-roster-second", "task-type-roster", "Second check", 2)
      .run();
    await db
      .prepare(
        "INSERT INTO task_type_checks (id, task_type_id, name, position) VALUES (?, ?, ?, ?)",
      )
      .bind("check-roster-first", "task-type-roster", "First check", 1)
      .run();
    await db
      .prepare(
        "INSERT INTO organizations (id, tenant_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind("org-roster", tenantId, "Roster org", "roster", createdAt)
      .run();
    for (const deletionCase of deletionCases) {
      const employeeId = `employee-${deletionCase.name}`;
      await db
        .prepare(
          "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(employeeId, tenantId, "occupation-roster", employeeId, createdAt)
        .run();
      await db
        .prepare(
          "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, status, position, created_at, body, operator_guided) VALUES (?, ?, ?, ?, ?, ?, 'waiting', 1, ?, ?, 0)",
        )
        .bind(
          deletionCase.taskId,
          tenantId,
          employeeId,
          "org-roster",
          "task-type-roster",
          deletionCase.taskId,
          createdAt,
          `body ${deletionCase.taskId}`,
        )
        .run();
      if (deletionCase.hasUsage) {
        await db
          .prepare(
            "INSERT INTO task_planning_ai_usages (id, tenant_id, task_id, model, input_tokens, output_tokens, cost_yen, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            `usage-${deletionCase.taskId}`,
            tenantId,
            deletionCase.taskId,
            "gpt-6-luna",
            10,
            10,
            5,
            createdAt,
          )
          .run();
      }
    }
    await db
      .prepare(
        "INSERT INTO tenant_ai_budgets (tenant_id, monthly_cap_yen, benefit_program, start_month, end_month) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(tenantId, 69000, "venueHalfMonthly", "2027-01", "2027-03")
      .run();
  }, 60000);

  afterAll(async () => {
    await harness.close();
  });

  it("deletes task text while retaining planning costs in both monthly aggregations", async () => {
    for (const deletionCase of deletionCases) {
      const employeeId = `employee-${deletionCase.name}`;
      await expect(
        repository.deleteEmployeeWork(tenantId, employeeId),
      ).resolves.toBeUndefined();
      const remainingTasks = await harness.env.DB.prepare(
        "SELECT COUNT(*) AS count FROM tasks WHERE tenant_id = ? AND id = ?",
      )
        .bind(tenantId, deletionCase.taskId)
        .first<{ count: number }>();
      expect({
        name: deletionCase.name,
        remainingTasks: remainingTasks?.count,
      }).toEqual({ name: deletionCase.name, remainingTasks: 0 });
      const remainingUsages = await harness.env.DB.prepare(
        "SELECT COUNT(*) AS count FROM task_planning_ai_usages WHERE tenant_id = ? AND task_id = ?",
      )
        .bind(tenantId, deletionCase.taskId)
        .first<{ count: number }>();
      expect({
        name: deletionCase.name,
        remainingUsages: remainingUsages?.count,
      }).toEqual({
        name: deletionCase.name,
        remainingUsages: deletionCase.hasUsage ? 1 : 0,
      });
    }
    await expect(
      taskRunnerRepository.listAiUsageCosts(
        tenantId,
        "2027-01-01T00:00:00.000Z",
        "2027-02-01T00:00:00.000Z",
      ),
    ).resolves.toEqual([
      {
        model: "gpt-6-luna",
        costYen: 5,
        startedAt: createdAt,
      },
    ]);
    await expect(
      taskRunnerRepository.listBenefitTenantCosts(
        new Date("2027-02-01T00:00:00.000Z"),
      ),
    ).resolves.toMatchObject([{ tenantId, costYen: 5 }]);
  });

  it("keeps occupation identity and salary in the occupation list", async () => {
    const occupations = await repository.listOccupations();
    expect(occupations[0]).toMatchObject({
      id: "occupation-roster",
      name: "Roster occupation",
      monthlySalaryYen: 120000,
    });
  });

  it("lists occupation task types and checks in database order", async () => {
    await expect(repository.listOccupations()).resolves.toEqual([
      {
        id: "occupation-roster",
        name: "Roster occupation",
        monthlySalaryYen: 120000,
        employeeCost: null,
        taskTypes: [
          {
            id: "task-type-roster",
            name: "Roster task type",
            checks: ["First check", "Second check"],
          },
          {
            id: "task-type-roster-later",
            name: "Roster later task type",
            checks: [],
          },
        ],
      },
      {
        id: "occupation-empty",
        name: "Empty occupation",
        monthlySalaryYen: 110000,
        employeeCost: null,
        taskTypes: [],
      },
    ]);
  });

  it("clears step-run output while retaining its AI usage row", async () => {
    const db = harness.env.DB;
    await db
      .prepare(
        "INSERT INTO task_steps (id, tenant_id, task_id, position, status, instruction) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind("step-delete", tenantId, "task-with-usage", 1, "completed", "work")
      .run();
    await db
      .prepare(
        "INSERT INTO task_step_runs (id, tenant_id, task_step_id, started_at, ended_at, result, output, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        "run-delete",
        tenantId,
        "step-delete",
        createdAt,
        createdAt,
        "passed",
        "sensitive output",
        null,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO task_step_run_ai_usages (id, tenant_id, task_step_run_id, model, input_tokens, output_tokens, cost_yen) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .bind("run-usage-delete", tenantId, "run-delete", "gpt-6-luna", 1, 1, 5)
      .run();
    await repository.deleteEmployeeWork(
      tenantId,
      "employee-with-planning-usage",
    );
    const run = await db
      .prepare("SELECT output FROM task_step_runs WHERE id = ?")
      .bind("run-delete")
      .first<{ output: string | null }>();
    const usage = await db
      .prepare(
        "SELECT COUNT(*) AS count FROM task_step_run_ai_usages WHERE id = ?",
      )
      .bind("run-usage-delete")
      .first<{ count: number }>();
    expect(run?.output).toBeNull();
    expect(usage?.count).toBe(1);
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestHarness, type TestHarness } from "@/test/harness";
import { D1TaskRunnerRepository } from "./d1TaskRunnerRepository";

const tenantId = "tenant-cost-limit";
const employeeId = "employee-cost-limit";
const createdAt = "2027-01-05T00:00:00.000Z";

describe("D1TaskRunnerRepository cost limit persistence", {
  timeout: 60000,
}, () => {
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
      .bind(tenantId, "Cost limit tenant", createdAt)
      .run();
    await db
      .prepare(
        "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind("occupation-cost-limit", "Cost limit occupation", 140000, createdAt)
      .run();
    await db
      .prepare(
        "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind(
        "task-type-cost-limit",
        "occupation-cost-limit",
        "Cost limit task",
        createdAt,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO organizations (id, tenant_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(
        "org-cost-limit",
        tenantId,
        "Cost limit org",
        "cost-limit",
        createdAt,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(
        employeeId,
        tenantId,
        "occupation-cost-limit",
        "Cost limit employee",
        createdAt,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, status, position, created_at, body, operator_guided, cost_limit_held) VALUES (?, ?, ?, ?, ?, ?, 'working', ?, ?, ?, 0, 1)",
      )
      .bind(
        "task-held",
        tenantId,
        employeeId,
        "org-cost-limit",
        "task-type-cost-limit",
        "Held task",
        1,
        createdAt,
        "body",
      )
      .run();
  }, 60000);

  afterAll(async () => {
    await harness.close();
  });

  it("sums planning and step AI usages across tenants", async () => {
    await repository.insertPlanningAiUsage({
      id: "planning-cost",
      tenantId,
      taskId: "task-held",
      model: "gpt-6-luna",
      inputTokens: 1,
      outputTokens: 1,
      costYen: 7,
      createdAt,
    });
    await repository.insertAiUsage({
      id: "step-cost",
      tenantId,
      taskStepRunId: "run-cost",
      model: "gpt-6-luna",
      inputTokens: 1,
      outputTokens: 1,
      costYen: 11,
      createdAt,
    });
    await expect(repository.sumRecordedAiCostYen()).resolves.toBe(18);
  });

  it("persists and lists a cost-limit-held task", async () => {
    const task = await repository.findTask(tenantId, "task-held");
    expect(task).toMatchObject({ costLimitHeld: true });
    await expect(
      repository.listCostLimitHeldTasks(tenantId, employeeId),
    ).resolves.toEqual([
      expect.objectContaining({ id: "task-held", costLimitHeld: true }),
    ]);
  });
});

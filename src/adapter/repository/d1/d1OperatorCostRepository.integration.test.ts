import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestHarness, type TestHarness } from "@/test/harness";
import { D1OperatorCostRepository } from "./d1OperatorCostRepository";

const tenantId = "tenant-operator-cost";
const employeeId = "employee-operator-cost";
const fromIso = "2027-01-01T00:00:00.000Z";
const toIso = "2027-02-01T00:00:00.000Z";

describe("D1 operator cost repository", { timeout: 60000 }, () => {
  let harness: TestHarness;
  let repository: D1OperatorCostRepository;

  beforeAll(async () => {
    harness = await createTestHarness();
    repository = new D1OperatorCostRepository(harness.env.DB);
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
    const db = harness.env.DB;
    await db
      .prepare("INSERT INTO tenants (id, name, created_at) VALUES (?, ?, ?)")
      .bind(tenantId, "Operator cost tenant", fromIso)
      .run();
    await db
      .prepare(
        "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind(
        "occupation-operator-cost",
        "Operator cost occupation",
        280000,
        fromIso,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind(
        "task-type-operator-cost",
        "occupation-operator-cost",
        "Typed task",
        fromIso,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO organizations (id, tenant_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(
        "org-operator-cost",
        tenantId,
        "Operator cost org",
        "operator-cost",
        fromIso,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(
        employeeId,
        tenantId,
        "occupation-operator-cost",
        "Cost employee",
        fromIso,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, body, status, position, created_at, operator_guided) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        "task-typed",
        tenantId,
        employeeId,
        "org-operator-cost",
        "task-type-operator-cost",
        "Typed task title",
        "Typed task body",
        "completed",
        1,
        fromIso,
        0,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, body, status, position, created_at, operator_guided) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        "task-untyped",
        tenantId,
        employeeId,
        "org-operator-cost",
        null,
        "Untyped task title",
        "Untyped task body",
        "completed",
        2,
        fromIso,
        0,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO task_steps (id, tenant_id, task_id, position, status, instruction) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(
        "step-typed",
        tenantId,
        "task-typed",
        1,
        "completed",
        "Typed instruction",
      )
      .run();
    await db
      .prepare(
        "INSERT INTO task_step_runs (id, tenant_id, task_step_id, started_at, ended_at, result, error) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        "run-in-range",
        tenantId,
        "step-typed",
        "2027-01-10T00:00:00.000Z",
        "2027-01-10T00:01:00.000Z",
        "passed",
        null,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO task_step_run_ai_usages (id, tenant_id, task_step_run_id, model, input_tokens, output_tokens, cost_yen) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        "step-usage-in-range",
        tenantId,
        "run-in-range",
        "gpt-6-luna",
        10,
        20,
        20,
      )
      .run();
    await db
      .prepare(
        "INSERT INTO task_planning_ai_usages (id, tenant_id, task_id, model, input_tokens, output_tokens, cost_yen, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        "planning-typed-in-range",
        tenantId,
        "task-typed",
        "gpt-6-luna",
        10,
        20,
        30,
        "2027-01-11T00:00:00.000Z",
      )
      .run();
    await db
      .prepare(
        "INSERT INTO task_planning_ai_usages (id, tenant_id, task_id, model, input_tokens, output_tokens, cost_yen, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        "planning-untyped-in-range",
        tenantId,
        "task-untyped",
        "gpt-6-luna",
        10,
        20,
        7,
        "2027-01-12T00:00:00.000Z",
      )
      .run();
    await db
      .prepare(
        "INSERT INTO task_planning_ai_usages (id, tenant_id, task_id, model, input_tokens, output_tokens, cost_yen, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        "planning-out-of-range",
        tenantId,
        "task-typed",
        "gpt-6-luna",
        10,
        20,
        100,
        "2026-12-31T23:59:59.999Z",
      )
      .run();
    await db
      .prepare(
        "INSERT INTO operator_consultations (id, tenant_id, task_id, status, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .bind(
        "consultation-typed",
        tenantId,
        "task-typed",
        "open",
        "2027-01-13T00:00:00.000Z",
      )
      .run();
  }, 60000);

  afterAll(async () => {
    await harness.close();
  });

  it("keeps typed step-run usage with its type name and excludes out-of-range usage", async () => {
    await harness.env.DB.prepare(
      "DELETE FROM task_planning_ai_usages WHERE tenant_id = ? AND created_at >= ? AND created_at < ?",
    )
      .bind(tenantId, fromIso, toIso)
      .run();

    await expect(repository.listAiUsages({ fromIso, toIso })).resolves.toEqual([
      {
        employeeId,
        tenantId,
        taskId: "task-typed",
        taskTypeName: "Typed task",
        taskTitle: "Typed task title",
        createdAt: fromIso,
        consulted: true,
        costYen: 20,
      },
    ]);
  });

  it("lists typed and untyped task costs from planning and step-run usage in the range", async () => {
    await expect(repository.listAiUsages({ fromIso, toIso })).resolves.toEqual([
      {
        employeeId,
        tenantId,
        taskId: "task-typed",
        taskTypeName: "Typed task",
        taskTitle: "Typed task title",
        createdAt: fromIso,
        consulted: true,
        costYen: 50,
      },
      {
        employeeId,
        tenantId,
        taskId: "task-untyped",
        taskTypeName: null,
        taskTitle: "Untyped task title",
        createdAt: fromIso,
        consulted: false,
        costYen: 7,
      },
    ]);
  });

  it("persists and reads the selected AI model on an employee", async () => {
    await expect(
      repository.updateEmployeeAiModel(employeeId, "gpt-6.1-terra"),
    ).resolves.toBe(true);
    await expect(
      repository.findEmployeeSelectedAiModel(tenantId, employeeId),
    ).resolves.toBe("gpt-6.1-terra");
    await expect(
      repository.updateEmployeeAiModel(employeeId, null),
    ).resolves.toBe(true);
    await expect(
      repository.findEmployeeSelectedAiModel(tenantId, employeeId),
    ).resolves.toBeNull();
  });
});

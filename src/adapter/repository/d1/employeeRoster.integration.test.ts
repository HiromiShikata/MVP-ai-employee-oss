import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  createTestHarness,
  roleInsertStatement,
  roleScopeInsertStatement,
  type TestHarness,
  tenantInsertStatement,
  userInsertStatement,
  userRoleInsertStatement,
  warmPasswordHash,
} from "@/test/harness";

const password = "employee-test-password";
async function login(harness: TestHarness, email: string) {
  const response = await harness.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(response.status).toBe(200);
  return response.headers.get("set-cookie")?.split(";")[0] ?? "";
}

describe("employee roster HTTP contract", { timeout: 60000 }, () => {
  let harness: TestHarness;
  beforeAll(async () => {
    harness = await createTestHarness();
    await warmPasswordHash(password);
  }, 60000);
  beforeEach(async () => {
    await harness.reset();
    const database = harness.env.DB;
    const ownerUser = await userInsertStatement(database, {
      id: "owner",
      tenantId: "tenant-a",
      email: "owner@example.test",
      name: "Owner",
      password,
    });
    const managerUser = await userInsertStatement(database, {
      id: "manager",
      tenantId: "tenant-a",
      email: "manager@example.test",
      name: "Manager",
      password,
    });
    await database.batch([
      tenantInsertStatement(database, "tenant-a", "Tenant A"),
      tenantInsertStatement(database, "tenant-b", "Tenant B"),
      ownerUser,
      roleInsertStatement(database, {
        id: "role-owner",
        tenantId: "tenant-a",
        name: "Owner",
        fixed: 1,
      }),
      userRoleInsertStatement(database, {
        userId: "owner",
        tenantId: "tenant-a",
        roleId: "role-owner",
      }),
      roleInsertStatement(database, {
        id: "role-manager",
        tenantId: "tenant-a",
        name: "Manager",
      }),
      managerUser,
      userRoleInsertStatement(database, {
        userId: "manager",
        tenantId: "tenant-a",
        roleId: "role-manager",
      }),
      roleScopeInsertStatement(database, {
        roleId: "role-manager",
        tenantId: "tenant-a",
        permissionCode: "task_view",
      }),
      roleScopeInsertStatement(database, {
        roleId: "role-manager",
        tenantId: "tenant-a",
        permissionCode: "employee_management",
      }),
      database
        .prepare(
          "INSERT INTO organizations (id, tenant_id, name, code, parent_organization_id) VALUES (?, ?, ?, ?, ?)",
        )
        .bind("org-a", "tenant-a", "A", "a", null),
      database
        .prepare(
          "INSERT INTO organizations (id, tenant_id, name, code, parent_organization_id) VALUES (?, ?, ?, ?, ?)",
        )
        .bind("org-b", "tenant-b", "B", "b", null),
      database
        .prepare(
          "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
        )
        .bind("occupation-a", "Analyst", 140000, new Date().toISOString()),
    ]);
  });

  it("supports authenticated list, hire, instruction versioning, photo, contracts and month-end end", async () => {
    const cookie = await login(harness, "owner@example.test");
    const offers = await harness.request("/api/occupation-offers", {
      headers: { cookie },
    });
    expect(offers.status).toBe(200);
    const hire = await harness.request("/api/employees", {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({
        occupationId: "occupation-a",
        count: 1,
        organizationId: "org-a",
      }),
    });
    expect(hire.status).toBe(201);
    const created = (await hire.json()) as { items: Array<{ id: string }> };
    const id = created.items[0].id;
    expect(
      (await harness.request("/api/employees", { headers: { cookie } })).status,
    ).toBe(200);
    expect(
      (
        await harness.request(`/api/employees/${id}/instruction`, {
          method: "PUT",
          headers: { cookie, "content-type": "application/json" },
          body: JSON.stringify({ name: "Analyst", body: "v1" }),
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await harness.request(`/api/employees/${id}/instruction`, {
          method: "PUT",
          headers: { cookie, "content-type": "application/json" },
          body: JSON.stringify({ name: "Analyst", body: "v2" }),
        })
      ).status,
    ).toBe(200);
    const image = new Uint8Array([137, 80, 78, 71]);
    expect(
      (
        await harness.request(`/api/employees/${id}/photo`, {
          method: "PUT",
          headers: { cookie, "content-type": "image/png" },
          body: image,
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await harness.request(`/api/employees/${id}/photo`, {
          headers: { cookie },
        })
      ).status,
    ).toBe(200);
    expect(
      (await harness.request("/api/contracts", { headers: { cookie } })).status,
    ).toBe(200);
    const contracts = await harness.request("/api/contracts", {
      headers: { cookie },
    });
    const list = (await contracts.json()) as {
      items: Array<{ contractId: string }>;
    };
    expect(
      (
        await harness.request(
          `/api/contracts/${list.items[0].contractId}/end`,
          { method: "PUT", headers: { cookie } },
        )
      ).status,
    ).toBe(204);
    expect(
      (
        await harness.request(
          `/api/contracts/${list.items[0].contractId}/end`,
          { method: "PUT", headers: { cookie } },
        )
      ).status,
    ).toBe(204);
  });

  it("enforces session authentication and reports invalid cross-company identifiers as not_found", async () => {
    expect((await harness.request("/api/employees")).status).toBe(401);
    const cookie = await login(harness, "manager@example.test");
    expect(
      (
        await harness.request("/api/employees/other-company-id", {
          headers: { cookie },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await harness.request("/api/employees", {
          method: "POST",
          headers: { cookie, "content-type": "application/json" },
          body: JSON.stringify({
            occupationId: "occupation-a",
            count: 1,
            organizationId: "org-a",
          }),
        })
      ).status,
    ).toBe(403);
    const ownerCookie = await login(harness, "owner@example.test");
    expect(
      (
        await harness.request("/api/employees", {
          method: "POST",
          headers: { cookie: ownerCookie, "content-type": "application/json" },
          body: JSON.stringify({
            occupationId: "occupation-a",
            count: 1,
            organizationId: "org-b",
          }),
        })
      ).status,
    ).toBe(404);
  });

  it("deletes work for employees retired for more than 30 days", async () => {
    const { default: worker } = await import("@/worker/index");
    await harness.env.DB.prepare(
      "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
    )
      .bind(
        "task-type-a",
        "occupation-a",
        "Task type",
        new Date().toISOString(),
      )
      .run();

    const now = Date.now();
    const oldEndedAt = new Date(now - 31 * 24 * 60 * 60 * 1000).toISOString();
    const recentEndedAt = new Date(
      now - 29 * 24 * 60 * 60 * 1000,
    ).toISOString();
    for (const [employeeId, contractId, endedAt] of [
      ["employee-old", "contract-old", oldEndedAt],
      ["employee-recent", "contract-recent", recentEndedAt],
    ]) {
      await harness.env.DB.prepare(
        "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
      )
        .bind(
          employeeId,
          "tenant-a",
          "occupation-a",
          employeeId,
          new Date().toISOString(),
        )
        .run();
      await harness.env.DB.prepare(
        "INSERT INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
        .bind(
          contractId,
          "tenant-a",
          employeeId,
          140000,
          new Date(now - 60 * 24 * 60 * 60 * 1000).toISOString(),
          endedAt,
        )
        .run();
      await harness.env.DB.prepare(
        "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
        .bind(
          `task-${employeeId}`,
          "tenant-a",
          employeeId,
          "org-a",
          "task-type-a",
          employeeId,
          "waiting",
          1,
          new Date().toISOString(),
        )
        .run();
    }

    for (const employeeId of ["employee-old", "employee-recent"]) {
      const taskId = `task-${employeeId}`;
      await harness.env.DB.prepare(
        "INSERT INTO task_steps (id, tenant_id, task_id, position, status, instruction) VALUES (?, ?, ?, ?, ?, ?)",
      )
        .bind(`step-${employeeId}`, "tenant-a", taskId, 1, "waiting", "Do work")
        .run();
      await harness.env.DB.prepare(
        "INSERT INTO task_step_runs (id, tenant_id, task_step_id, started_at, result, error) VALUES (?, ?, ?, ?, ?, ?)",
      )
        .bind(
          `run-${employeeId}`,
          "tenant-a",
          `step-${employeeId}`,
          new Date().toISOString(),
          "run result",
          "run error",
        )
        .run();
      await harness.env.DB.prepare(
        "INSERT INTO task_results (id, tenant_id, task_id, version, body, status) VALUES (?, ?, ?, ?, ?, ?)",
      )
        .bind(
          `result-${employeeId}`,
          "tenant-a",
          taskId,
          1,
          "Result",
          "completed",
        )
        .run();
      await harness.env.DB.prepare(
        "INSERT INTO customer_consultations (id, tenant_id, task_id, question, created_at) VALUES (?, ?, ?, ?, ?)",
      )
        .bind(
          `consultation-${employeeId}`,
          "tenant-a",
          taskId,
          "Question",
          new Date().toISOString(),
        )
        .run();
      await harness.env.DB.prepare(
        "INSERT INTO customer_consultation_options (id, tenant_id, customer_consultation_id, label, effect) VALUES (?, ?, ?, ?, ?)",
      )
        .bind(
          `option-${employeeId}`,
          "tenant-a",
          `consultation-${employeeId}`,
          "Option",
          "Effect",
        )
        .run();
    }

    await harness.env.DB.prepare(
      "INSERT INTO task_step_run_ai_usages (id, tenant_id, task_step_run_id, model, input_tokens, output_tokens, cost_yen) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(
        "ai-usage-employee-old",
        "tenant-a",
        "run-employee-old",
        "model",
        10,
        20,
        30,
      )
      .run();
    await harness.env.DB.prepare(
      "INSERT INTO task_step_runs (id, tenant_id, task_step_id, started_at, result, error) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(
        "run-without-usage",
        "tenant-a",
        "step-employee-old",
        new Date().toISOString(),
        "unused result",
        "unused error",
      )
      .run();

    await worker.scheduled(
      { cron: "0 15 * * *" } as ScheduledController,
      harness.env,
      {} as ExecutionContext,
    );

    const countRows = async (table: string, ids: string[]) =>
      (
        await harness.env.DB.prepare(
          `SELECT COUNT(*) AS count FROM ${table} WHERE id IN (?, ?)`,
        )
          .bind(...ids)
          .first<{ count: number }>()
      )?.count;
    const relatedRows = {
      tasks: "task",
      task_steps: "step",
      task_results: "result",
      customer_consultations: "consultation",
      customer_consultation_options: "option",
    } as const;
    for (const [table, prefix] of Object.entries(relatedRows)) {
      await expect(
        countRows(table, [
          `${prefix}-employee-old`,
          `${prefix}-employee-recent`,
        ]),
      ).resolves.toBe(1);
    }
    await expect(
      countRows("task_step_runs", ["run-employee-old", "run-employee-recent"]),
    ).resolves.toBe(2);
    await expect(
      countRows("task_step_runs", ["run-without-usage", "run-employee-recent"]),
    ).resolves.toBe(1);
    await expect(
      countRows("task_step_run_ai_usages", [
        "ai-usage-employee-old",
        "missing",
      ]),
    ).resolves.toBe(1);
    await expect(
      harness.env.DB.prepare(
        "SELECT result, error FROM task_step_runs WHERE id = ?",
      )
        .bind("run-employee-old")
        .first<{ result: string | null; error: string | null }>(),
    ).resolves.toMatchObject({ result: null, error: null });
    await expect(
      countRows("employees", ["employee-old", "employee-recent"]),
    ).resolves.toBe(2);
    await expect(
      countRows("employee_contracts", ["contract-old", "contract-recent"]),
    ).resolves.toBe(2);
  });

  it("exports an employee's work and passed or delivered results as an attachment", async () => {
    const cookie = await login(harness, "manager@example.test");
    await harness.env.DB.prepare(
      "INSERT INTO user_organizations (id, tenant_id, user_id, organization_id, is_primary) VALUES (?, ?, ?, ?, ?)",
    )
      .bind("manager-org-export", "tenant-a", "manager", "org-a", 1)
      .run();
    await harness.env.DB.prepare(
      "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(
        "employee-export",
        "tenant-a",
        "occupation-a",
        "Export Employee",
        new Date().toISOString(),
      )
      .run();
    await harness.env.DB.prepare(
      "INSERT INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(
        "contract-export",
        "tenant-a",
        "employee-export",
        140000,
        new Date().toISOString(),
        null,
      )
      .run();
    await harness.env.DB.prepare(
      "INSERT INTO employee_organizations (id, tenant_id, employee_id, organization_id) VALUES (?, ?, ?, ?)",
    )
      .bind("employee-org-export", "tenant-a", "employee-export", "org-a")
      .run();
    await harness.env.DB.prepare(
      "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
    )
      .bind(
        "task-type-export",
        "occupation-a",
        "Export task type",
        new Date().toISOString(),
      )
      .run();
    await harness.env.DB.prepare(
      "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(
        "task-export",
        "tenant-a",
        "employee-export",
        "org-a",
        "task-type-export",
        "Export task",
        "delivered",
        1,
        new Date().toISOString(),
      )
      .run();
    for (const [id, version, body, status] of [
      ["result-passed", 1, "Passed result", "passed"],
      ["result-draft", 2, "Draft result", "draft"],
      ["result-delivered", 3, "Delivered result", "delivered"],
    ] as const) {
      await harness.env.DB.prepare(
        "INSERT INTO task_results (id, tenant_id, task_id, version, body, status) VALUES (?, ?, ?, ?, ?, ?)",
      )
        .bind(id, "tenant-a", "task-export", version, body, status)
        .run();
    }

    const response = await harness.request(
      "/api/employees/employee-export/work",
      {
        headers: { cookie },
      },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toMatch(/attachment/i);
    await expect(response.json()).resolves.toEqual({
      employee: { id: "employee-export", name: "Export Employee" },
      tasks: [
        {
          id: "task-export",
          title: "Export task",
          status: "delivered",
          results: [
            { version: 1, body: "Passed result" },
            { version: 3, body: "Delivered result" },
          ],
        },
      ],
    });
  });
});

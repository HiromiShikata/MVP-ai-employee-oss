import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  createTestHarness,
  roleInsertStatement,
  type TestHarness,
  tenantInsertStatement,
  userInsertStatement,
  userRoleInsertStatement,
  warmPasswordHash,
} from "@/test/harness";

const password = "employee-test-password";

async function login(harness: TestHarness): Promise<string> {
  const response = await harness.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.test", password }),
  });
  expect(response.status).toBe(200);
  return response.headers.get("set-cookie")?.split(";")[0] ?? "";
}

describe("customer-facing task result passed-only contract", {
  timeout: 60000,
}, () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await createTestHarness();
    await warmPasswordHash(password);
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
    harness.env.TASK_REVISION_ENABLED = "true";
    const now = new Date().toISOString();
    const ownerUser = await userInsertStatement(harness.env.DB, {
      id: "owner",
      tenantId: "tenant-a",
      email: "owner@example.test",
      name: "Owner",
      password,
    });
    await harness.env.DB.batch([
      tenantInsertStatement(harness.env.DB, "tenant-a", "Tenant A"),
      ownerUser,
      roleInsertStatement(harness.env.DB, {
        id: "owner-role",
        tenantId: "tenant-a",
        name: "Owner",
        fixed: 1,
      }),
      userRoleInsertStatement(harness.env.DB, {
        userId: "owner",
        tenantId: "tenant-a",
        roleId: "owner-role",
      }),
      harness.env.DB.prepare(
        "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
      ).bind("occupation-a", "Analyst", 140000, now),
      harness.env.DB.prepare(
        "INSERT INTO organizations (id, tenant_id, name, code, parent_organization_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind("org-a", "tenant-a", "Organization A", "org-a", null, now),
      harness.env.DB.prepare(
        "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
      ).bind("employee-a", "tenant-a", "occupation-a", "Employee A", now),
      harness.env.DB.prepare(
        "INSERT INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind("contract-a", "tenant-a", "employee-a", 140000, now, null),
      harness.env.DB.prepare(
        "INSERT INTO employee_organizations (id, tenant_id, employee_id, organization_id) VALUES (?, ?, ?, ?)",
      ).bind("employee-organization-a", "tenant-a", "employee-a", "org-a"),
      harness.env.DB.prepare(
        "INSERT INTO task_types (id, occupation_id, name, created_at) VALUES (?, ?, ?, ?)",
      ).bind("task-type-a", "occupation-a", "Task type A", now),
      harness.env.DB.prepare(
        "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, body, status, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        "task-a",
        "tenant-a",
        "employee-a",
        "org-a",
        "task-type-a",
        "Task A",
        "Task body",
        "delivered",
        1,
        now,
      ),
      harness.env.DB.prepare(
        "INSERT INTO task_results (id, tenant_id, task_id, version, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        "result-v1",
        "tenant-a",
        "task-a",
        1,
        "Result version one",
        "passed",
        now,
      ),
      harness.env.DB.prepare(
        "INSERT INTO task_results (id, tenant_id, task_id, version, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        "result-v2",
        "tenant-a",
        "task-a",
        2,
        "Result version two",
        "delivered",
        now,
      ),
      harness.env.DB.prepare(
        "INSERT INTO task_result_reviews (id, tenant_id, task_result_id, reviewer, status) VALUES (?, ?, ?, ?, ?)",
      ).bind("review-v1", "tenant-a", "result-v1", "Reviewer A", "passed"),
      harness.env.DB.prepare(
        "INSERT INTO task_result_reviews (id, tenant_id, task_result_id, reviewer, status) VALUES (?, ?, ?, ?, ?)",
      ).bind("review-v2", "tenant-a", "result-v2", "Reviewer A", "failed"),
    ]);
  }, 60000);

  it("returns the newest passed result from task progress", async () => {
    const cookie = await login(harness);
    const response = await harness.request("/api/tasks/task-a/progress", {
      headers: { cookie },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      result: { version: number; body: string } | null;
    };
    expect(body.result).toMatchObject({
      version: 1,
      body: "Result version one",
    });
    expect(body.result?.body).not.toContain("version two");
  });

  it("creates revision requests for the newest passed result", async () => {
    const cookie = await login(harness);
    const response = await harness.request(
      "/api/tasks/task-a/revision-requests",
      {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify({
          taskResultId: "result-v1",
          requests: [{ startLine: 1, endLine: 1, body: "Please revise" }],
        }),
      },
    );
    expect(response.status).toBe(201);
    await expect(
      harness.env.DB.prepare(
        "SELECT task_result_id AS taskResultId FROM task_result_revision_requests WHERE tenant_id = ?",
      )
        .bind("tenant-a")
        .all<{ taskResultId: string }>(),
    ).resolves.toMatchObject({ results: [{ taskResultId: "result-v1" }] });
  });

  it("exports only the newest passed result", async () => {
    const cookie = await login(harness);
    const response = await harness.request("/api/employees/employee-a/work", {
      headers: { cookie },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      tasks: Array<{ results: Array<{ version: number; body: string }> }>;
    };
    expect(body.tasks[0].results).toEqual([
      { version: 1, body: "Result version one" },
    ]);
  });

  it("searches only the newest passed result body", async () => {
    const cookie = await login(harness);
    const response = await harness.request("/api/task-search?query=Result", {
      headers: { cookie },
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      items: Array<{ matchedIn: string; snippet: string }>;
    };
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      matchedIn: "result",
      snippet: "Result version one",
    });
    expect(body.items[0].snippet).not.toContain("version two");
  });
});

import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  assignRole,
  createTestHarness,
  insertRole,
  insertTenant,
  insertUser,
  type TestHarness,
} from "@/test/harness";

const password = "revision-flag-password";

async function login(harness: TestHarness): Promise<string> {
  const response = await harness.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner@example.test", password }),
  });
  expect(response.status).toBe(200);
  return response.headers.get("set-cookie")?.split(";")[0] ?? "";
}

async function seedDeliveredTask(harness: TestHarness): Promise<void> {
  const now = "2026-12-01T00:00:00.000Z";
  await insertTenant(harness.env.DB, "tenant-a", "Tenant A");
  await insertUser(harness.env.DB, {
    id: "owner",
    tenantId: "tenant-a",
    email: "owner@example.test",
    name: "Owner",
    password,
  });
  await insertRole(harness.env.DB, {
    id: "owner-role",
    tenantId: "tenant-a",
    name: "Owner",
    fixed: 1,
  });
  await assignRole(harness.env.DB, "owner", "owner-role");
  await harness.env.DB.batch([
    harness.env.DB.prepare(
      "INSERT INTO occupations (id, name, monthly_salary_yen, created_at) VALUES (?, ?, ?, ?)",
    ).bind("occupation-a", "Analyst", 120000, now),
    harness.env.DB.prepare(
      "INSERT INTO organizations (id, tenant_id, name, code, parent_organization_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind("org-a", "tenant-a", "Organization A", "org-a", null, now),
    harness.env.DB.prepare(
      "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES (?, ?, ?, ?, ?)",
    ).bind("employee-a", "tenant-a", "occupation-a", "Employee A", now),
    harness.env.DB.prepare(
      "INSERT INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind("contract-a", "tenant-a", "employee-a", 120000, now, null),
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
      "first line\nsecond line",
      "passed",
      now,
    ),
  ]);
}

const revisionBody = {
  taskResultId: "result-v1",
  requests: [{ startLine: 2, endLine: 2, body: "Explain the second line" }],
};

async function requestRevision(harness: TestHarness, cookie: string) {
  return harness.request("/api/tasks/task-a/revision-requests", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(revisionBody),
  });
}

async function revisionRequestCount(harness: TestHarness): Promise<number> {
  const row = await harness.env.DB.prepare(
    "SELECT COUNT(*) AS count FROM task_result_revision_requests WHERE tenant_id = ?",
  )
    .bind("tenant-a")
    .first<{ count: number }>();
  return row?.count ?? 0;
}

describe("task revision feature flag golden path", { timeout: 60000 }, () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await createTestHarness();
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
    delete harness.env.TASK_REVISION_ENABLED;
    await seedDeliveredTask(harness);
  });

  describe("with TASK_REVISION_ENABLED unset", () => {
    it("refuses a customer revision request and leaves the delivered task unchanged", async () => {
      const cookie = await login(harness);
      const response = await requestRevision(harness, cookie);
      expect(response.status).toBe(400);
      expect(await revisionRequestCount(harness)).toBe(0);

      const progress = await harness.request("/api/tasks/task-a/progress", {
        headers: { cookie },
      });
      expect(progress.status).toBe(200);
      const body = (await progress.json()) as {
        resultVersions: { version: number }[];
        resolvedRevisionRequests: unknown[];
        result: { version: number; revisionRequests: unknown[] } | null;
      };
      expect(body.resultVersions.map(({ version }) => version)).toEqual([1]);
      expect(body.resolvedRevisionRequests).toEqual([]);
      expect(body.result?.version).toBe(1);
      expect(body.result?.revisionRequests).toEqual([]);
    });
  });

  describe("with TASK_REVISION_ENABLED set to true", () => {
    beforeEach(() => {
      harness.env.TASK_REVISION_ENABLED = "true";
    });

    it("accepts a customer revision request against the delivered version", async () => {
      const cookie = await login(harness);
      const response = await requestRevision(harness, cookie);
      expect(response.status).toBe(201);
      expect(await revisionRequestCount(harness)).toBe(1);

      const progress = await harness.request("/api/tasks/task-a/progress", {
        headers: { cookie },
      });
      expect(progress.status).toBe(200);
      const body = (await progress.json()) as {
        result: {
          version: number;
          revisionRequests: { resolvedVersion: number | null }[];
        } | null;
      };
      expect(body.result?.version).toBe(1);
      expect(body.result?.revisionRequests).toEqual([
        expect.objectContaining({ resolvedVersion: null }),
      ]);
    });

    it("rejects a request for a line the delivered version does not have", async () => {
      const cookie = await login(harness);
      const response = await harness.request(
        "/api/tasks/task-a/revision-requests",
        {
          method: "POST",
          headers: { "content-type": "application/json", cookie },
          body: JSON.stringify({
            taskResultId: "result-v1",
            requests: [{ startLine: 3, endLine: 3, body: "Beyond the end" }],
          }),
        },
      );
      expect(response.status).toBe(400);
      expect(await revisionRequestCount(harness)).toBe(0);
    });
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { D1AuditLogRepository } from "@/adapter/repository/d1/d1AuditLogRepository";
import { hashPassword } from "@/domain/password";
import {
  assignRole,
  createTestHarness,
  insertRole,
  insertTenant,
  insertUser,
  type TestHarness,
} from "@/test/harness";

const password = "Audit-log-password-123";

async function login(harness: TestHarness): Promise<string> {
  const response = await harness.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "owner-a@example.test", password }),
  });
  expect(response.status).toBe(200);
  const cookie = response.headers.get("set-cookie");
  if (!cookie) throw new Error("session cookie missing");
  return cookie.split(";", 1)[0];
}

describe("GET /api/audit-logs filters", { timeout: 60000 }, () => {
  let harness: TestHarness;
  let cookie: string;

  beforeAll(async () => {
    harness = await createTestHarness();
  }, 180000);

  beforeEach(async () => {
    await harness.reset();
    const passwordHash = await hashPassword(password);
    await insertTenant(harness.env.DB, "tenant-a", "Tenant A");
    await insertUser(harness.env.DB, {
      id: "owner-a",
      tenantId: "tenant-a",
      email: "owner-a@example.test",
      name: "Owner A",
      passwordHash,
    });
    await insertRole(harness.env.DB, {
      id: "owner-role-a",
      tenantId: "tenant-a",
      name: "Owner",
      fixed: 1,
    });
    await assignRole(harness.env.DB, "owner-a", "owner-role-a");
    await insertUser(harness.env.DB, {
      id: "actor-a",
      tenantId: "tenant-a",
      email: "actor-a@example.test",
      name: "Actor A",
      passwordHash,
    });
    await insertUser(harness.env.DB, {
      id: "actor-b",
      tenantId: "tenant-a",
      email: "actor-b@example.test",
      name: "Actor B",
      passwordHash,
    });
    await harness.env.DB.batch([
      harness.env.DB.prepare(
        "INSERT INTO audit_logs (id, tenant_id, user_id, action, entity_type, entity_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        "log-operation",
        "tenant-a",
        "actor-a",
        "tenant.settings_update",
        "Tenant",
        "tenant-a",
        "2027-01-10T00:00:00.000Z",
      ),
      harness.env.DB.prepare(
        "INSERT INTO audit_logs (id, tenant_id, user_id, action, entity_type, entity_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        "log-user",
        "tenant-a",
        "actor-b",
        "tenant.create",
        "Tenant",
        "tenant-a",
        "2027-01-11T00:00:00.000Z",
      ),
      harness.env.DB.prepare(
        "INSERT INTO audit_logs (id, tenant_id, user_id, action, entity_type, entity_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        "log-boundary",
        "tenant-a",
        null,
        "tenant.status_update",
        "Tenant",
        "tenant-a",
        "2027-01-12T00:00:00.000Z",
      ),
    ]);
    cookie = await login(harness);
  }, 60000);

  afterAll(async () => {
    await harness.close();
  });

  it("filters by operation, user, and inclusive period", async () => {
    const cases = [
      { query: "operation=tenant.settings_update", ids: ["log-operation"] },
      { query: "userId=actor-b", ids: ["log-user"] },
      {
        query: "from=2027-01-10T00:00:00.000Z&to=2027-01-12T00:00:00.000Z",
        ids: ["log-operation", "log-user", "log-boundary"],
      },
    ];
    for (const testCase of cases) {
      const response = await harness.request(
        `/api/audit-logs?${testCase.query}`,
        { headers: { cookie } },
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as { items: { id: string }[] };
      expect(body.items.map((item) => item.id)).toEqual(testCase.ids);
    }
  });

  it("lists audit logs newest first", async () => {
    const cases = [
      {
        query:
          "from=2027-01-10T00:00:00.000Z&to=2027-01-12T00:00:00.000Z",
        ids: ["log-boundary", "log-user", "log-operation"],
      },
    ];
    for (const testCase of cases) {
      const response = await harness.request(
        `/api/audit-logs?${testCase.query}`,
        { headers: { cookie } },
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as { items: { id: string }[] };
      expect(body.items.map((item) => item.id)).toEqual(testCase.ids);
    }
  });

  it("rejects an unknown operation with HTTP 400 and invalid", async () => {
    const response = await harness.request(
      "/api/audit-logs?operation=not.an.operation",
      { headers: { cookie } },
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "invalid" });
  });

  it("filters the D1 repository and joins actor names", async () => {
    const repository = new D1AuditLogRepository(harness.env.DB);
    const operation = await repository.list({
      tenantId: "tenant-a",
      fromUtc: "2027-01-10T00:00:00.000Z",
      toUtc: "2027-01-12T00:00:00.000Z",
      userId: null,
      operation: "tenant.settings_update",
      limit: 10,
      offset: 0,
    });
    expect(operation.items.map((item) => item.id)).toEqual(["log-operation"]);
    expect(operation.items[0]?.actorName).toBe("Actor A");

    const user = await repository.list({
      tenantId: "tenant-a",
      fromUtc: "2027-01-10T00:00:00.000Z",
      toUtc: "2027-01-12T00:00:00.000Z",
      userId: "actor-b",
      operation: null,
      limit: 10,
      offset: 0,
    });
    expect(user.items.map((item) => item.id)).toEqual(["log-user"]);

    const period = await repository.list({
      tenantId: "tenant-a",
      fromUtc: "2027-01-10T00:00:00.000Z",
      toUtc: "2027-01-12T00:00:00.000Z",
      userId: null,
      operation: null,
      limit: 10,
      offset: 0,
    });
    expect(period.items.map((item) => item.id)).toEqual([
      "log-boundary",
      "log-user",
      "log-operation",
    ]);
    expect(
      period.items.find((item) => item.id === "log-boundary")?.actorName,
    ).toBeNull();
  });

  it("lists distinct actors only from the requested tenant", async () => {
    await insertTenant(harness.env.DB, "tenant-b", "Tenant B");
    await insertUser(harness.env.DB, {
      id: "actor-other",
      tenantId: "tenant-b",
      email: "actor-other@example.test",
      name: "Other Tenant Actor",
      passwordHash: await hashPassword(password),
    });
    await harness.env.DB.prepare(
      "INSERT INTO audit_logs (id, tenant_id, user_id, action, entity_type, entity_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(
        "log-other",
        "tenant-b",
        "actor-other",
        "tenant.create",
        "Tenant",
        "tenant-b",
        "2027-01-10T00:00:00.000Z",
      )
      .run();
    const actors = await new D1AuditLogRepository(harness.env.DB).listActors(
      "tenant-a",
    );
    expect(actors).toEqual([
      { id: "actor-a", name: "Actor A" },
      { id: "actor-b", name: "Actor B" },
    ]);
    expect(actors).not.toContainEqual({
      id: "actor-other",
      name: "Other Tenant Actor",
    });
  });
});

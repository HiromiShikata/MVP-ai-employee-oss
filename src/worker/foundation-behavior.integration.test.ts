import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { hashPassword } from "@/domain/password";
import {
  assignRole,
  createTestHarness,
  grantScope,
  insertRole,
  insertTenant,
  insertUser,
  type TestHarness,
} from "@/test/harness";

const password = "Password-123";

async function login(harness: TestHarness, email: string, value = password) {
  const response = await harness.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: value }),
  });
  expect(response.status).toBe(200);
  const cookie = response.headers.get("set-cookie");
  if (!cookie) throw new Error("session cookie missing");
  return cookie.split(";", 1)[0];
}

async function seedFoundation(harness: TestHarness): Promise<void> {
  const passwordHash = await hashPassword(password);
  await insertTenant(harness.env.DB, "tenant-a", "Tenant A");
  await insertTenant(harness.env.DB, "tenant-b", "Tenant B");
  await insertUser(harness.env.DB, {
    id: "owner-a",
    tenantId: "tenant-a",
    email: "owner-a@example.test",
    name: "Owner A",
    passwordHash,
  });
  await insertUser(harness.env.DB, {
    id: "owner-b",
    tenantId: "tenant-b",
    email: "owner-b@example.test",
    name: "Owner B",
    passwordHash,
  });
  await insertUser(harness.env.DB, {
    id: "manager-a",
    tenantId: "tenant-a",
    email: "manager-a@example.test",
    name: "Manager A",
    passwordHash,
  });
  await insertUser(harness.env.DB, {
    id: "auditor-a",
    tenantId: "tenant-a",
    email: "auditor-a@example.test",
    name: "Auditor A",
    passwordHash,
  });
  await insertRole(harness.env.DB, {
    id: "owner-role-a",
    tenantId: "tenant-a",
    name: "Owner",
    fixed: 1,
  });
  await insertRole(harness.env.DB, {
    id: "owner-role-b",
    tenantId: "tenant-b",
    name: "Owner",
    fixed: 1,
  });
  await insertRole(harness.env.DB, {
    id: "manager-role-a",
    tenantId: "tenant-a",
    name: "Manager",
  });
  await insertRole(harness.env.DB, {
    id: "auditor-role-a",
    tenantId: "tenant-a",
    name: "Auditor",
  });
  await assignRole(harness.env.DB, "owner-a", "owner-role-a");
  await assignRole(harness.env.DB, "owner-b", "owner-role-b");
  await assignRole(harness.env.DB, "manager-a", "manager-role-a");
  await assignRole(harness.env.DB, "auditor-a", "auditor-role-a");
  await grantScope(harness.env.DB, "manager-role-a", "user_role_management");
  await grantScope(harness.env.DB, "auditor-role-a", "audit_log_view");
  await harness.env.DB.prepare(
    "INSERT INTO organizations (id, tenant_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(
      "department-a",
      "tenant-a",
      "Department A",
      "DA",
      new Date().toISOString(),
    )
    .run();
}

describe("foundation behavior contract", { timeout: 60000 }, () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await createTestHarness();
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
    await seedFoundation(harness);
  }, 60000);

  afterAll(async () => {
    await harness.close();
  });

  it("routes operator tenant benefits through D1 with the complete error contract", async () => {
    await insertUser(harness.env.DB, {
      id: "super-admin",
      tenantId: null,
      email: "super@example.test",
      name: "Super",
      password,
      isSuperAdmin: 1,
    });
    const superCookie = await login(harness, "super@example.test");
    const managerCookie = await login(harness, "manager-a@example.test");
    expect(
      (
        await harness.request("/api/operator/tenants/tenant-a/benefit", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ startMonth: "2027-01" }),
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await harness.request("/api/operator/tenants/tenant-a/benefit", {
          method: "PUT",
          headers: {
            "content-type": "application/json",
            cookie: managerCookie,
          },
          body: JSON.stringify({ startMonth: "2027-01" }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await harness.request("/api/operator/tenants/tenant-a/benefit", {
          method: "PUT",
          headers: { "content-type": "application/json", cookie: superCookie },
          body: JSON.stringify({ startMonth: "2027-13" }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await harness.request("/api/operator/tenants/tenant-a/benefit", {
          method: "PUT",
          headers: { "content-type": "application/json", cookie: superCookie },
          body: JSON.stringify({
            startMonth: "2027-01",
            employeeId: "employee-not-contracted",
          }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await harness.request("/api/operator/tenants/missing/benefit", {
          method: "PUT",
          headers: { "content-type": "application/json", cookie: superCookie },
          body: JSON.stringify({ startMonth: "2027-01" }),
        })
      ).status,
    ).toBe(404);
    const success = await harness.request(
      "/api/operator/tenants/tenant-a/benefit",
      {
        method: "PUT",
        headers: { "content-type": "application/json", cookie: superCookie },
        body: JSON.stringify({ startMonth: "2027-01" }),
      },
    );
    expect(success.status).toBe(200);
    expect(await success.json()).toMatchObject({
      benefit: {
        tenantId: "tenant-a",
        monthlyCapYen: 72000,
        startMonth: "2027-01",
        endMonth: "2027-03",
      },
    });
    const benefitAuditRows = await harness.env.DB.prepare(
      "SELECT tenant_id, user_id, action, entity_type, entity_id FROM audit_logs WHERE action = ?",
    )
      .bind("tenant.benefit.grant")
      .all<{
        tenant_id: string;
        user_id: string;
        action: string;
        entity_type: string;
        entity_id: string;
      }>();
    expect(benefitAuditRows.results).toEqual([
      {
        tenant_id: "tenant-a",
        user_id: "super-admin",
        action: "tenant.benefit.grant",
        entity_type: "Tenant",
        entity_id: "tenant-a",
      },
    ]);
    for (let index = 0; index < 10; index += 1) {
      await insertTenant(
        harness.env.DB,
        `benefit-${index}`,
        `Benefit ${index}`,
      );
      await harness.request(`/api/operator/tenants/benefit-${index}/benefit`, {
        method: "PUT",
        headers: { "content-type": "application/json", cookie: superCookie },
        body: JSON.stringify({ startMonth: "2027-01" }),
      });
    }
    const auditRowsBeforeRefusedGrant = await harness.env.DB.prepare(
      "SELECT id FROM audit_logs WHERE action = ?",
    )
      .bind("tenant.benefit.grant")
      .all();
    expect(
      (
        await harness.request("/api/operator/tenants/tenant-b/benefit", {
          method: "PUT",
          headers: { "content-type": "application/json", cookie: superCookie },
          body: JSON.stringify({ startMonth: "2027-01" }),
        })
      ).status,
    ).toBe(409);
    const refusedBenefitAuditRows = await harness.env.DB.prepare(
      "SELECT tenant_id, user_id, action, entity_type, entity_id FROM audit_logs WHERE action = ?",
    )
      .bind("tenant.benefit.grant")
      .all();
    expect(refusedBenefitAuditRows.results).toHaveLength(
      auditRowsBeforeRefusedGrant.results.length,
    );
  }, 60000);

  it("records user, role, department, import and settings changes and scopes audit logs by company", async () => {
    const ownerACookie = await login(harness, "owner-a@example.test");
    const ownerBCookie = await login(harness, "owner-b@example.test");
    const auditorCookie = await login(harness, "auditor-a@example.test");

    await harness.request("/api/users/invitations", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: ownerACookie },
      body: JSON.stringify({
        email: "invited-a@example.test",
        name: "Invited A",
        roleIds: [],
        organizationIds: [],
      }),
    });
    await harness.request("/api/roles", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: ownerACookie },
      body: JSON.stringify({
        name: "Auditor",
        permissionCodes: ["audit_log_view"],
      }),
    });
    await harness.request("/api/organizations", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: ownerACookie },
      body: JSON.stringify({ name: "Department B", code: "DB" }),
    });
    await harness.request("/api/settings", {
      method: "PUT",
      headers: { "content-type": "application/json", cookie: ownerACookie },
      body: JSON.stringify({ name: "Tenant A Updated" }),
    });
    await harness.request("/api/imports/organizations", {
      method: "POST",
      headers: { "content-type": "text/csv", cookie: ownerACookie },
      body: "code,name,parent_code\nDC,Department C,",
    });
    await harness.request("/api/settings", {
      method: "PUT",
      headers: { "content-type": "application/json", cookie: ownerBCookie },
      body: JSON.stringify({ name: "Tenant B Updated" }),
    });

    const response = await harness.request(
      "/api/audit-logs?limit=100&offset=0",
      {
        headers: { cookie: auditorCookie },
      },
    );
    expect(response.status).toBe(200);
    const logs = (await response.json()) as {
      items: { actorUserId: string; operation: string; objectType: string }[];
    };
    expect(logs.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ actorUserId: "owner-a", objectType: "User" }),
        expect.objectContaining({ actorUserId: "owner-a", objectType: "Role" }),
        expect.objectContaining({
          actorUserId: "owner-a",
          objectType: "Organization",
        }),
        expect.objectContaining({
          actorUserId: "owner-a",
          objectType: "FileImport",
        }),
        expect.objectContaining({
          actorUserId: "owner-a",
          objectType: "Tenant",
        }),
      ]),
    );
    expect(logs.items.every((item) => item.actorUserId === "owner-a")).toBe(
      true,
    );
    expect(
      (
        await harness.request("/api/audit-logs?limit=100&offset=0", {
          headers: { cookie: ownerBCookie },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await harness.request("/api/audit-logs?limit=100&offset=0", {
          headers: { cookie: await login(harness, "manager-a@example.test") },
        })
      ).status,
    ).toBe(403);
  });

  it.each([
    ["image/png", new Uint8Array([137, 80, 78, 71])],
    ["application/json", new Uint8Array([123, 125])],
    ["text/plain", new Uint8Array([1, 2, 3])],
  ])(
    "requires tenant_settings and image content for company logos: %s",
    async (contentType, body) => {
      const ownerCookie = await login(harness, "owner-a@example.test");
      const response = await harness.request("/api/tenant/logo", {
        method: "PUT",
        headers: { "content-type": contentType, cookie: ownerCookie },
        body,
      });
      expect(response.status).toBe(contentType === "image/png" ? 200 : 400);
    },
  );

  it("keeps company logos private and limits their size", async () => {
    const ownerACookie = await login(harness, "owner-a@example.test");
    const ownerBCookie = await login(harness, "owner-b@example.test");
    const image = new Uint8Array([137, 80, 78, 71]);
    const upload = await harness.request("/api/tenant/logo", {
      method: "PUT",
      headers: { "content-type": "image/png", cookie: ownerACookie },
      body: image,
    });
    expect(upload.status).toBe(200);
    expect(
      (
        await harness.request("/api/tenant/logo", {
          headers: { cookie: ownerACookie },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await harness.request("/api/tenant/logo", {
          headers: { cookie: ownerBCookie },
        })
      ).status,
    ).toBe(403);
    const tooLarge = await harness.request("/api/tenant/logo", {
      method: "PUT",
      headers: { "content-type": "image/png", cookie: ownerACookie },
      body: new Uint8Array(2 * 1024 * 1024 + 1),
    });
    expect(tooLarge.status).toBe(400);
  });

  it("rejects company logo uploads without tenant_settings", async () => {
    const managerCookie = await login(harness, "manager-a@example.test");
    const response = await harness.request("/api/tenant/logo", {
      method: "PUT",
      headers: { "content-type": "image/png", cookie: managerCookie },
      body: new Uint8Array([137, 80, 78, 71]),
    });
    expect(response.status).toBe(403);
  });

  it("stores and serves only the logged-in user's profile photo", async () => {
    const ownerACookie = await login(harness, "owner-a@example.test");
    const ownerBCookie = await login(harness, "owner-b@example.test");
    const image = new Uint8Array([137, 80, 78, 71]);
    const upload = await harness.request("/api/profile/photo", {
      method: "PUT",
      headers: { "content-type": "image/png", cookie: ownerACookie },
      body: image,
    });
    expect(upload.status).toBe(200);
    expect(
      (
        await harness.request("/api/profile/photo", {
          headers: { cookie: ownerACookie },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await harness.request("/api/profile/photo", {
          headers: { cookie: ownerBCookie },
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await harness.request("/api/profile/photo", {
          method: "PUT",
          headers: { "content-type": "text/plain", cookie: ownerACookie },
          body: new Uint8Array([1, 2, 3]),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await harness.request("/api/profile/photo", {
          method: "PUT",
          headers: { "content-type": "image/png", cookie: ownerACookie },
          body: new Uint8Array(2 * 1024 * 1024 + 1),
        })
      ).status,
    ).toBe(400);
  });

  it("preserves the role scopes for invited and imported users", async () => {
    const ownerCookie = await login(harness, "owner-a@example.test");
    await insertRole(harness.env.DB, {
      id: "invited-role",
      tenantId: "tenant-a",
      name: "Task reviewer",
    });
    await grantScope(harness.env.DB, "invited-role", "task_view");
    const output: string[] = [];
    const logSpy = vi
      .spyOn(console, "log")
      .mockImplementation((value: string) => output.push(value));
    await harness.request("/api/users/invitations", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: ownerCookie },
      body: JSON.stringify({
        email: "invited-role@example.test",
        name: "Invited",
        roleIds: ["invited-role"],
        organizationIds: [],
      }),
    });
    const token = output[0]?.match(/\/invitations\/([^\s]+)$/)?.[1];
    expect(token).toBeTruthy();
    const accepted = await harness.request(`/api/invitations/${token}/accept`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Invited",
        password: "Invited-123",
        agreedToPrivacyPolicy: true,
      }),
    });
    expect(accepted.status).toBe(200);
    const invitedCookie = accepted.headers.get("set-cookie")?.split(";", 1)[0];
    const invitedSession = await harness.request("/api/auth/session", {
      headers: { cookie: invitedCookie ?? "" },
    });
    expect((await invitedSession.json()).permissions).toEqual(["task_view"]);
    logSpy.mockRestore();

    await insertUser(harness.env.DB, {
      id: "imported-role-user",
      tenantId: "tenant-a",
      email: "imported-role@example.test",
      name: "Before import",
      password,
    });
    await harness.request("/api/imports/users", {
      method: "POST",
      headers: { "content-type": "text/csv", cookie: ownerCookie },
      body: "email,name,organization_code,role_name\nimported-role@example.test,Imported,DA,Task reviewer",
    });
    const importedCookie = await login(harness, "imported-role@example.test");
    const importedSession = await harness.request("/api/auth/session", {
      headers: { cookie: importedCookie },
    });
    expect((await importedSession.json()).permissions).toEqual(["task_view"]);
  });

  it("rejects a role grant outside the actor's scopes", async () => {
    const managerCookie = await login(harness, "manager-a@example.test");
    const response = await harness.request("/api/roles", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: managerCookie },
      body: JSON.stringify({
        name: "Overreach",
        permissionCodes: ["tenant_settings"],
      }),
    });
    expect(response.status).toBe(403);
  });
});

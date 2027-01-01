import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  roleInsertStatement,
  sharedTestHarness,
  type TestHarness,
  tenantInsertStatement,
  userInsertStatement,
  userRoleInsertStatement,
  warmPasswordHash,
} from "@/test/harness";

const ownerPassword = "Password-123";

type OwnerSessionRow = {
  token_hash: string;
  user_id: string;
  expires_at: string;
  created_at: string;
};

describe("foundation CSV imports", { timeout: 60000 }, () => {
  let harness: TestHarness;
  let cookie: string;
  let ownerSession: OwnerSessionRow | null = null;

  async function ownerFixtureStatements(
    database: D1Database,
  ): Promise<D1PreparedStatement[]> {
    return [
      tenantInsertStatement(database, "tenant-a", "Tenant A"),
      await userInsertStatement(database, {
        id: "owner-a",
        tenantId: "tenant-a",
        email: "owner@example.test",
        name: "Owner",
        password: ownerPassword,
      }),
      roleInsertStatement(database, {
        id: "owner-role-a",
        tenantId: "tenant-a",
        name: "Owner",
        fixed: 1,
      }),
      roleInsertStatement(database, {
        id: "operator-role-a",
        tenantId: "tenant-a",
        name: "Operator",
      }),
      userRoleInsertStatement(database, {
        userId: "owner-a",
        tenantId: "tenant-a",
        roleId: "owner-role-a",
      }),
      database
        .prepare(
          "INSERT INTO organizations (id, tenant_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(
          "engineering",
          "tenant-a",
          "Engineering",
          "engineering",
          new Date().toISOString(),
        ),
    ];
  }

  beforeAll(async () => {
    harness = await sharedTestHarness();
    await warmPasswordHash(ownerPassword);
    await harness.reset();
    const database = harness.env.DB;
    await database.batch(await ownerFixtureStatements(database));
    const login = await harness.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "owner@example.test",
        password: ownerPassword,
      }),
    });
    const setCookie = login.headers.get("set-cookie");
    if (!setCookie) throw new Error("session cookie missing");
    cookie = setCookie.split(";", 1)[0];
    ownerSession = await database
      .prepare(
        "SELECT token_hash, user_id, expires_at, created_at FROM sessions WHERE user_id = ?",
      )
      .bind("owner-a")
      .first<OwnerSessionRow>();
    if (ownerSession === null) throw new Error("owner session row missing");
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
    const database = harness.env.DB;
    const statements = await ownerFixtureStatements(database);
    if (ownerSession === null) throw new Error("owner session row missing");
    statements.push(
      database
        .prepare(
          "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
        )
        .bind(
          ownerSession.token_hash,
          ownerSession.user_id,
          ownerSession.expires_at,
          ownerSession.created_at,
        ),
    );
    await database.batch(statements);
  });

  it("imports departments with parent_code, including a parent declared later", async () => {
    const response = await harness.request("/api/imports/organizations", {
      method: "POST",
      headers: { "content-type": "text/csv", cookie },
      body: "code,name,parent_code\nchild,Child,parent\nparent,Parent,",
    });
    expect(response.status).toBe(201);
    await expect(
      harness.env.DB.prepare(
        "SELECT code, parent_organization_id FROM organizations ORDER BY code",
      ).all(),
    ).resolves.toMatchObject({
      results: [
        { code: "child", parent_organization_id: expect.any(String) },
        { code: "engineering", parent_organization_id: null },
        { code: "parent", parent_organization_id: null },
      ],
    });
  });

  it("returns an error row for an unknown parent_code", async () => {
    const response = await harness.request("/api/imports/organizations", {
      method: "POST",
      headers: { "content-type": "text/csv", cookie },
      body: "code,name,parent_code\nchild,Child,missing",
    });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      errors: [{ line: 2 }],
    });
  });

  it("imports users using role_name", async () => {
    const response = await harness.request("/api/imports/users", {
      method: "POST",
      headers: { "content-type": "text/csv", cookie },
      body: "email,name,organization_code,role_name\nperson@example.test,Person,engineering,Operator",
    });
    expect(response.status).toBe(201);
  });

  it("returns an error row for an unknown role_name", async () => {
    const response = await harness.request("/api/imports/users", {
      method: "POST",
      headers: { "content-type": "text/csv", cookie },
      body: "email,name,organization_code,role_name\nperson@example.test,Person,engineering,Missing",
    });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      errors: [{ line: 2 }],
    });
  });
});

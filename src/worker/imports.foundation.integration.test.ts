import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  assignRole,
  insertRole,
  insertTenant,
  insertUser,
  sharedTestHarness,
  type TestHarness,
} from "@/test/harness";

describe("foundation CSV imports", { timeout: 60000 }, () => {
  let harness: TestHarness;
  let cookie: string;

  beforeAll(async () => {
    harness = await sharedTestHarness();
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
    await insertTenant(harness.env.DB, "tenant-a", "Tenant A");
    await insertUser(harness.env.DB, {
      id: "owner-a",
      tenantId: "tenant-a",
      email: "owner@example.test",
      name: "Owner",
      password: "Password-123",
    });
    await insertRole(harness.env.DB, {
      id: "owner-role-a",
      tenantId: "tenant-a",
      name: "Owner",
      fixed: 1,
    });
    await insertRole(harness.env.DB, {
      id: "operator-role-a",
      tenantId: "tenant-a",
      name: "Operator",
    });
    await assignRole(harness.env.DB, "owner-a", "owner-role-a");
    await harness.env.DB.prepare(
      "INSERT INTO organizations (id, tenant_id, name, code, created_at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(
        "engineering",
        "tenant-a",
        "Engineering",
        "engineering",
        new Date().toISOString(),
      )
      .run();
    const login = await harness.request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "owner@example.test",
        password: "Password-123",
      }),
    });
    const setCookie = login.headers.get("set-cookie");
    if (!setCookie) throw new Error("session cookie missing");
    cookie = setCookie.split(";", 1)[0];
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

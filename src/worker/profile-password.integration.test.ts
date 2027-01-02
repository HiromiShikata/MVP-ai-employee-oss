import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { hashPassword } from "@/domain/password";
import {
  createTestHarness,
  insertTenant,
  insertUser,
  type TestHarness,
} from "@/test/harness";

const currentPassword = "Password-123";
const newPassword = "Password-456";
const email = "owner-a@example.test";

async function login(
  harness: TestHarness,
  value: string,
): Promise<{ status: number; cookie: string | null }> {
  const response = await harness.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: value }),
  });
  const cookie = response.headers.get("set-cookie");
  return {
    status: response.status,
    cookie: cookie ? cookie.split(";", 1)[0] : null,
  };
}

async function changePassword(
  harness: TestHarness,
  cookie: string,
  body: { currentPassword: string; newPassword: string },
) {
  return harness.request("/api/profile/password", {
    method: "PUT",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}

describe("profile password change", { timeout: 180000 }, () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await createTestHarness();
  }, 180000);

  beforeEach(async () => {
    await harness.reset();
    await insertTenant(harness.env.DB, "tenant-a", "Tenant A");
    await insertUser(harness.env.DB, {
      id: "owner-a",
      tenantId: "tenant-a",
      email,
      name: "Owner A",
      passwordHash: await hashPassword(currentPassword),
    });
  }, 180000);

  afterAll(async () => {
    await harness.close();
  });

  it("changes the password when the current one is correct, and ends the old sessions", async () => {
    const first = await login(harness, currentPassword);
    const second = await login(harness, currentPassword);
    if (!first.cookie || !second.cookie) throw new Error("cookie missing");

    const response = await changePassword(harness, first.cookie, {
      currentPassword,
      newPassword,
    });

    expect(response.status).toBe(204);
    expect(
      (
        await harness.request("/api/auth/session", {
          headers: { cookie: first.cookie },
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await harness.request("/api/auth/session", {
          headers: { cookie: second.cookie },
        })
      ).status,
    ).toBe(401);
    expect((await login(harness, currentPassword)).status).toBe(401);
    expect((await login(harness, newPassword)).status).toBe(200);
  });

  it("records the password change in the audit log without the password value", async () => {
    const session = await login(harness, currentPassword);
    if (!session.cookie) throw new Error("cookie missing");

    await changePassword(harness, session.cookie, {
      currentPassword,
      newPassword,
    });

    const rows = await harness.env.DB.prepare(
      "SELECT tenant_id, user_id, action, entity_type, entity_id FROM audit_logs WHERE action = ?",
    )
      .bind("user_password.change")
      .all<{
        tenant_id: string;
        user_id: string;
        action: string;
        entity_type: string;
        entity_id: string;
      }>();
    expect(rows.results).toEqual([
      {
        tenant_id: "tenant-a",
        user_id: "owner-a",
        action: "user_password.change",
        entity_type: "User",
        entity_id: "owner-a",
      },
    ]);
    const serialized = JSON.stringify(rows.results);
    expect(serialized).not.toContain(newPassword);
    expect(serialized).not.toContain(currentPassword);
  });

  it.each([
    {
      name: "a wrong current password",
      body: { currentPassword: "Wrong-Password-1", newPassword },
      status: 400,
      message: "現在のパスワードが違います",
    },
    {
      name: "a new password shorter than 8 characters",
      body: { currentPassword, newPassword: "short" },
      status: 400,
      message: "パスワードは 8 文字以上にしてください",
    },
  ])(
    "rejects $name with a Japanese reason and keeps the password",
    async ({ body, status, message }) => {
      const session = await login(harness, currentPassword);
      if (!session.cookie) throw new Error("cookie missing");

      const response = await changePassword(harness, session.cookie, body);

      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error: message });
      expect((await login(harness, currentPassword)).status).toBe(200);
      expect(
        (
          await harness.request("/api/auth/session", {
            headers: { cookie: session.cookie },
          })
        ).status,
      ).toBe(200);
      const rows = await harness.env.DB.prepare(
        "SELECT action FROM audit_logs WHERE action = ?",
      )
        .bind("user_password.change")
        .all();
      expect(rows.results).toEqual([]);
    },
  );

  it("rejects the request without a session", async () => {
    const response = await harness.request("/api/profile/password", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword }),
    });

    expect(response.status).toBe(401);
  });
});

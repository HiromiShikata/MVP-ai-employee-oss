import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  createTestHarness,
  insertTenant,
  insertUser,
  type TestHarness,
} from "@/test/harness";

const password = "Password-123";
const path = "/api/profile/notification-preference";

async function signIn(harness: TestHarness): Promise<string> {
  const login = await harness.request("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "member-a@example.test", password }),
  });
  expect(login.status).toBe(200);
  const cookie = login.headers.get("set-cookie")?.split(";", 1)[0];
  expect(cookie).toBeTruthy();
  return cookie ?? "";
}

describe("notification preference D1 contract", { timeout: 60000 }, () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await createTestHarness();
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
    await insertTenant(harness.env.DB, "tenant-a");
    await insertUser(harness.env.DB, {
      id: "member-a",
      tenantId: "tenant-a",
      email: "member-a@example.test",
      name: "Member A",
      password,
    });
  });

  it("starts with the in-app channel only, saves a choice, and rejects turning both off", async () => {
    const cookie = await signIn(harness);

    const initial = await harness.request(path, { headers: { cookie } });
    expect(initial.status).toBe(200);
    expect(await initial.json()).toEqual({ inApp: true, email: false });

    const saved = await harness.request(path, {
      method: "PUT",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ inApp: false, email: true }),
    });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ inApp: false, email: true });

    const reloaded = await harness.request(path, { headers: { cookie } });
    expect(await reloaded.json()).toEqual({ inApp: false, email: true });

    const rejected = await harness.request(path, {
      method: "PUT",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ inApp: false, email: false }),
    });
    expect(rejected.status).toBe(400);

    const unchanged = await harness.request(path, { headers: { cookie } });
    expect(await unchanged.json()).toEqual({ inApp: false, email: true });
  });

  it("rejects a body whose channel flags are not booleans", async () => {
    const cookie = await signIn(harness);
    const response = await harness.request(path, {
      method: "PUT",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ inApp: "yes", email: true }),
    });
    expect(response.status).toBe(400);
  });
});

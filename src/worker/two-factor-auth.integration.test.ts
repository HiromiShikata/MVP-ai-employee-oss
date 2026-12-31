import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { totpCodeAt, totpTimeStepAt } from "@/domain/entity/totp";
import {
  createTestHarness,
  insertTenant,
  insertUser,
  type TestHarness,
} from "@/test/harness";

const password = "Password-123";
const secretKey = btoa("0123456789abcdef".repeat(2));

async function jsonResponse(
  response: Response,
): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

async function requestJson(
  harness: TestHarness,
  path: string,
  init: RequestInit,
): Promise<{ response: Response; body: Record<string, unknown> }> {
  const response = await harness.request(path, init);
  return { response, body: await jsonResponse(response) };
}

describe("two-factor authentication D1 contract", { timeout: 60000 }, () => {
  let harness: TestHarness;

  beforeAll(async () => {
    harness = await createTestHarness();
  }, 60000);

  beforeEach(async () => {
    await harness.reset();
    Object.assign(harness.env, { TWO_FACTOR_SECRET_KEY: secretKey });
    await insertTenant(harness.env.DB, "tenant-a");
    await insertUser(harness.env.DB, {
      id: "owner-a",
      tenantId: "tenant-a",
      email: "owner-a@example.test",
      name: "Owner A",
      password,
    });
  });

  it("runs setup and confirmation, seals the D1 secret, gates login, accepts one recovery code, and disables", async () => {
    const login = await requestJson(harness, "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "owner-a@example.test", password }),
    });
    expect(login.response.status).toBe(200);
    const sessionCookie = login.response.headers
      .get("set-cookie")
      ?.split(";", 1)[0];
    expect(sessionCookie).toBeTruthy();

    const setup = await requestJson(harness, "/api/profile/two-factor/setup", {
      method: "POST",
      headers: { cookie: sessionCookie ?? "" },
    });
    expect(setup.response.status).toBe(200);
    expect(setup.body).toEqual({
      secret: expect.any(String),
      otpauthUri: expect.stringContaining("otpauth://totp/"),
    });
    const secret = String(setup.body.secret);
    const stored = await harness.env.DB.prepare(
      "SELECT sealed_secret FROM two_factor_credentials WHERE user_id = ?",
    )
      .bind("owner-a")
      .first<{ sealed_secret: string }>();
    expect(stored?.sealed_secret).toBeTruthy();
    expect(stored?.sealed_secret).not.toContain(secret);

    const setupCode = await totpCodeAt(secret, totpTimeStepAt(new Date()));
    const confirm = await requestJson(
      harness,
      "/api/profile/two-factor/confirm",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: sessionCookie ?? "",
        },
        body: JSON.stringify({ code: setupCode }),
      },
    );
    expect(confirm.response.status).toBe(200);
    expect(confirm.body.recoveryCodes).toEqual(
      expect.arrayContaining([expect.any(String)]),
    );
    const recoveryCode = (confirm.body.recoveryCodes as string[])[0];

    const gated = await requestJson(harness, "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "owner-a@example.test", password }),
    });
    expect(gated.body).toEqual({
      step: "two_factor",
      challengeToken: expect.any(String),
    });
    expect(gated.response.headers.get("set-cookie")).toBeNull();
    const challengeToken = String(gated.body.challengeToken);

    const wrong = await harness.request("/api/auth/two-factor", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ challengeToken, code: "000000" }),
    });
    expect(wrong.status).toBe(400);

    const completed = await requestJson(harness, "/api/auth/two-factor", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ challengeToken, recoveryCode }),
    });
    expect(completed.response.status).toBe(200);
    const completedCookie = completed.response.headers
      .get("set-cookie")
      ?.split(";", 1)[0];
    expect(completedCookie).toBeTruthy();

    const secondChallenge = await requestJson(harness, "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "owner-a@example.test", password }),
    });
    const reused = await harness.request("/api/auth/two-factor", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        challengeToken: secondChallenge.body.challengeToken,
        recoveryCode,
      }),
    });
    expect(reused.status).toBe(400);

    const disable = await harness.request("/api/profile/two-factor", {
      method: "DELETE",
      headers: {
        "content-type": "application/json",
        cookie: completedCookie ?? "",
      },
      body: JSON.stringify({
        code: await totpCodeAt(secret, totpTimeStepAt(new Date())),
      }),
    });
    expect(disable.status).toBe(204);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    { label: "unset", key: undefined },
    { label: "invalid", key: "not-a-32-byte-base64-key" },
  ])(
    "rejects two-factor setup with an explicit error and stores nothing when the secret key is $label",
    async ({ key }) => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      if (key === undefined) {
        delete harness.env.TWO_FACTOR_SECRET_KEY;
      } else {
        harness.env.TWO_FACTOR_SECRET_KEY = key;
      }

      const login = await requestJson(harness, "/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "owner-a@example.test", password }),
      });
      const sessionCookie = login.response.headers
        .get("set-cookie")
        ?.split(";", 1)[0];

      const setup = await requestJson(
        harness,
        "/api/profile/two-factor/setup",
        {
          method: "POST",
          headers: { cookie: sessionCookie ?? "" },
        },
      );

      expect(setup.response.status).toBe(500);
      expect(
        logged.mock.calls
          .flat()
          .map((value) =>
            value instanceof Error ? value.message : String(value),
          ),
      ).toEqual(
        expect.arrayContaining([
          expect.stringContaining("TWO_FACTOR_SECRET_KEY"),
        ]),
      );
      const stored = await harness.env.DB.prepare(
        "SELECT sealed_secret FROM two_factor_credentials WHERE user_id = ?",
      )
        .bind("owner-a")
        .first();
      expect(stored).toBeNull();
    },
  );

  it("keeps ordinary password login working without a two-factor secret key", async () => {
    delete harness.env.TWO_FACTOR_SECRET_KEY;

    const login = await requestJson(harness, "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "owner-a@example.test", password }),
    });

    expect(login.response.status).toBe(200);
    expect(login.body.id).toBe("owner-a");
    expect(login.response.headers.get("set-cookie")).toBeTruthy();
  });
});

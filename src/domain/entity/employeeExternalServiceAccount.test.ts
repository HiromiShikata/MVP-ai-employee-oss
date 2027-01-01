import { describe, expect, it } from "vitest";
import { isAccessTokenFresh } from "./employeeExternalServiceAccount";
import { oauthStateIsUsable } from "./externalServiceOAuthState";

const NOW = "2026-12-30T01:00:00.000Z";

describe("isAccessTokenFresh", () => {
  it.each([
    {
      name: "treats a token without an expiry as fresh",
      expiresAt: null,
      expected: true,
    },
    {
      name: "accepts a token that lasts beyond the margin",
      expiresAt: "2026-12-30T02:00:00.000Z",
      expected: true,
    },
    {
      name: "refreshes a token inside the margin",
      expiresAt: "2026-12-30T01:00:30.000Z",
      expected: false,
    },
    {
      name: "refreshes an expired token",
      expiresAt: "2026-12-30T00:00:00.000Z",
      expected: false,
    },
  ])("$name", ({ expiresAt, expected }) => {
    expect(isAccessTokenFresh(expiresAt, NOW, 60_000)).toBe(expected);
  });
});

describe("oauthStateIsUsable", () => {
  const state = {
    stateHash: "h",
    tenantId: "t1",
    purpose: "employee_account" as const,
    externalServiceId: "slack",
    employeeId: "emp-1",
    actorUserId: "owner-1",
    expiresAt: "2026-12-30T01:10:00.000Z",
    consumedAt: null,
    createdAt: NOW,
  };
  it.each([
    { name: "usable before expiry and unconsumed", change: {}, expected: true },
    {
      name: "not usable once consumed",
      change: { consumedAt: NOW },
      expected: false,
    },
    {
      name: "not usable after expiry",
      change: { expiresAt: "2026-12-30T00:59:00.000Z" },
      expected: false,
    },
  ])("$name", ({ change, expected }) => {
    expect(oauthStateIsUsable({ ...state, ...change }, NOW)).toBe(expected);
  });
});

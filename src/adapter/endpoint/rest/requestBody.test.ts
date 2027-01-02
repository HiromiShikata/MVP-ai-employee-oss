import { describe, expect, it } from "vitest";

import { DomainError } from "@/domain/entity/domainError";

import { requestBodyOptionalNullableString } from "./requestBody";

describe("requestBodyOptionalNullableString", () => {
  it.each([
    { name: "absent key", body: {}, expected: null },
    { name: "null value", body: { key: null }, expected: null },
    { name: "empty string", body: { key: "" }, expected: null },
    { name: "identifier", body: { key: "org-1" }, expected: "org-1" },
  ])("returns $expected for $name", ({ body, expected }) => {
    expect(requestBodyOptionalNullableString(body, "key")).toBe(expected);
  });

  it.each([
    { name: "number", body: { key: 1 } },
    { name: "boolean", body: { key: true } },
    { name: "object", body: { key: {} } },
  ])("rejects a $name as invalid input", ({ body }) => {
    expect(() => requestBodyOptionalNullableString(body, "key")).toThrow(
      DomainError,
    );
  });
});

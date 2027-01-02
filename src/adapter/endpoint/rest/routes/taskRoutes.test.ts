import { describe, expect, it } from "vitest";
import { DomainError } from "../../../../domain/entity/domainError";
import { requestedVersionOf } from "./taskRoutes";

describe("requestedVersionOf", () => {
  it.each([
    { value: null, expected: null },
    { value: "latest", expected: null },
    { value: "1", expected: 1 },
    { value: "12", expected: 12 },
  ])("reads the version query $value as $expected", ({ value, expected }) => {
    expect(requestedVersionOf(value)).toBe(expected);
  });

  it.each([
    { value: "abc" },
    { value: "0" },
    { value: "-1" },
    { value: "1.5" },
    { value: "" },
  ])("rejects the version query $value as invalid", ({ value }) => {
    expect(() => requestedVersionOf(value)).toThrow(DomainError);
  });
});

import { describe, expect, it } from "vitest";
import { auditLogQueryString } from "./auditLogQuery";

describe("auditLogQueryString", () => {
  it.each([
    {
      name: "both bounds",
      filter: {
        fromDate: "2027-01-01",
        toDate: "2027-01-31",
        userId: "user-a",
        operation: "tenant.create",
      },
      expected:
        "from=2026-12-31T15%3A00%3A00.000Z&to=2027-01-31T14%3A59%3A59.999Z&userId=user-a&operation=tenant.create",
    },
    {
      name: "only from",
      filter: { fromDate: "2027-01-01", toDate: "", userId: "", operation: "" },
      expected: "from=2026-12-31T15%3A00%3A00.000Z",
    },
    {
      name: "only to",
      filter: { fromDate: "", toDate: "2027-01-31", userId: "", operation: "" },
      expected: "to=2027-01-31T14%3A59%3A59.999Z",
    },
    {
      name: "only user",
      filter: { fromDate: "", toDate: "", userId: "user-a", operation: "" },
      expected: "userId=user-a",
    },
    {
      name: "only operation",
      filter: {
        fromDate: "",
        toDate: "",
        userId: "",
        operation: "tenant.create",
      },
      expected: "operation=tenant.create",
    },
    {
      name: "all empty",
      filter: { fromDate: "", toDate: "", userId: "", operation: "" },
      expected: "",
    },
  ])("returns the exact query for $name", ({ filter, expected }) => {
    expect(auditLogQueryString(filter)).toBe(expected);
  });
});

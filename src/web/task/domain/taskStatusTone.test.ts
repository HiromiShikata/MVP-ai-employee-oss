import { describe, expect, it } from "vitest";
import { taskStatusTone } from "./taskStatusTone";

describe("taskStatusTone", () => {
  it.each([
    ["working", null, "working"],
    ["held", "operator_consultation", "consulting"],
    ["held", "customer_consultation", "consulting"],
    ["held", "account_expired", "stopped"],
    ["delivered", null, "delivered"],
    ["waiting", null, "neutral"],
    ["completed", null, "neutral"],
    ["canceled", null, "neutral"],
  ] as const)("maps %s/%s to %s", (status, heldReason, expected) => {
    expect(taskStatusTone(status, heldReason)).toBe(expected);
  });
});

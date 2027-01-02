import { describe, expect, it } from "vitest";

import { taskStatusLabelOf } from "./taskStatusLabel";

describe("taskStatusLabelOf for a cost-limit-held task", () => {
  it.each([
    {
      status: "held" as const,
      heldReason: null,
      costLimitHeld: true,
      expected: "作業が一時的に待っています",
    },
    {
      status: "held" as const,
      heldReason: "operator_consultation" as const,
      costLimitHeld: false,
      expected: "運営に相談中",
    },
    {
      status: "waiting" as const,
      heldReason: null,
      costLimitHeld: true,
      expected: "待ち",
    },
  ])(
    "returns the customer label for $status with costLimitHeld=$costLimitHeld",
    (input) => {
      expect(taskStatusLabelOf(input)).toBe(input.expected);
      if (input.costLimitHeld) {
        expect(taskStatusLabelOf(input)).not.toMatch(/\\d|円/);
      }
    },
  );
});

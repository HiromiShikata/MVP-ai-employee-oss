import { describe, expect, it } from "vitest";

import { EMPLOYEE_AI_MODEL_NAMES } from "@/domain/entity/employeeAiModel";
import { aiUsageCostByModelOf } from "./aiUsageCost";

describe("aiUsageCostByModelOf", () => {
  it.each([
    {
      name: "no rows gives zero for every model",
      rows: [],
      expected: {
        "gpt-6-luna": 0,
        "gpt-6.1-terra": 0,
        "claude-sonnet-5.6": 0,
        scripted: 0,
      },
    },
    {
      name: "adds up the cost of each model and leaves the others at zero",
      rows: [
        { model: "gpt-6-luna" as const, costYen: 3 },
        { model: "gpt-6-luna" as const, costYen: 4 },
        { model: "claude-sonnet-5.6" as const, costYen: 10 },
      ],
      expected: {
        "gpt-6-luna": 7,
        "gpt-6.1-terra": 0,
        "claude-sonnet-5.6": 10,
        scripted: 0,
      },
    },
  ])("$name", ({ rows, expected }) => {
    expect(aiUsageCostByModelOf(rows)).toEqual(expected);
  });

  it("has a key for every model name", () => {
    expect(Object.keys(aiUsageCostByModelOf([])).sort()).toEqual(
      [...EMPLOYEE_AI_MODEL_NAMES].sort(),
    );
  });
});

import { describe, expect, it } from "vitest";

import { simulatedCommandResultOf, summarizeSoak } from "./soakReport";

describe("summarizeSoak", () => {
  it("computes the pass ratio, the time share of each model and the cost at the given public prices", () => {
    const summary = summarizeSoak({
      delivered: 9,
      held: 1,
      overlapViolations: 0,
      maxGapSeconds: 0,
      modelSeconds: { "gpt-6-luna": 300, "claude-sonnet-5.6": 100 },
      modelTokens: {
        "gpt-6-luna": { input: 1000000, output: 500000 },
        "claude-sonnet-5.6": { input: 0, output: 0 },
      },
      pricesYenPerMillionTokens: {
        "gpt-6-luna": { input: 100, output: 200 },
        "claude-sonnet-5.6": { input: 300, output: 400 },
      },
    });
    expect(summary.passRatio).toBe(0.9);
    expect(summary.timeShare).toEqual({
      "gpt-6-luna": 0.75,
      "claude-sonnet-5.6": 0.25,
    });
    expect(summary.costYen).toEqual({
      "gpt-6-luna": 200,
      "claude-sonnet-5.6": 0,
    });
    expect(summary.totalCostYen).toBe(200);
    expect(summary.overlapViolations).toBe(0);
  });

  it("reports the cost as unknown when no public price is given", () => {
    const summary = summarizeSoak({
      delivered: 1,
      held: 0,
      overlapViolations: 0,
      maxGapSeconds: 0,
      modelSeconds: { "gpt-6-luna": 10 },
      modelTokens: { "gpt-6-luna": { input: 1, output: 1 } },
      pricesYenPerMillionTokens: null,
    });
    expect(summary.costYen).toBeNull();
    expect(summary.totalCostYen).toBeNull();
  });

  it("reports an overlap of one employee's two working tasks instead of hiding it", () => {
    const summary = summarizeSoak({
      delivered: 0,
      held: 0,
      overlapViolations: 2,
      maxGapSeconds: 0,
      modelSeconds: {},
      modelTokens: {},
      pricesYenPerMillionTokens: null,
    });
    expect(summary.overlapViolations).toBe(2);
    expect(summary.passRatio).toBeNull();
  });
});

describe("simulatedCommandResultOf", () => {
  const snapshot = ["sh", "-c", "snapshot"] as const;
  it("changes the snapshot after each work call and passes every other command", () => {
    const cases = [
      {
        name: "snapshot before any work",
        argv: snapshot,
        workCalls: 0,
        output: "snapshot-0",
      },
      {
        name: "snapshot after one work call",
        argv: snapshot,
        workCalls: 1,
        output: "snapshot-1",
      },
      {
        name: "check command",
        argv: ["npm", "test"],
        workCalls: 1,
        output: "simulated check passed",
      },
    ];
    for (const item of cases) {
      expect(
        simulatedCommandResultOf(item.argv, snapshot, item.workCalls),
        item.name,
      ).toEqual({
        exitCode: 0,
        output: item.output,
      });
    }
  });
});

import { describe, expect, it } from "vitest";

import {
  chooseEmployeeAiModel,
  nextStepToRun,
  operatorConsultationReasonOf,
} from "./taskRunnerRules";

describe("operatorConsultationReasonOf", () => {
  const quiet = {
    stepRunFailures: 0,
    checkFailures: 0,
    ambiguousRequest: false,
    decisionNeeded: null,
    elapsedMinutes: 0,
    estimatedMinutes: 10,
  } as const;
  const cases = [
    { name: "no trigger", facts: quiet, expected: null },
    {
      name: "two failures of the same step do not consult yet",
      facts: { ...quiet, stepRunFailures: 2 },
      expected: null,
    },
    {
      name: "third failure of the same step",
      facts: { ...quiet, stepRunFailures: 3 },
      expected: "repeatedStepFailure",
    },
    {
      name: "six rejected checks of one task",
      facts: { ...quiet, checkFailures: 6 },
      expected: "repeatedCheckFailure",
    },
    {
      name: "ambiguous request",
      facts: { ...quiet, ambiguousRequest: true },
      expected: "ambiguousRequest",
    },
    {
      name: "money decision",
      facts: { ...quiet, decisionNeeded: "money" },
      expected: "decisionNeeded",
    },
    {
      name: "contract decision",
      facts: { ...quiet, decisionNeeded: "contract" },
      expected: "decisionNeeded",
    },
    {
      name: "personal data decision",
      facts: { ...quiet, decisionNeeded: "personalData" },
      expected: "decisionNeeded",
    },
    {
      name: "exactly three times the estimate is still allowed",
      facts: { ...quiet, elapsedMinutes: 30, estimatedMinutes: 10 },
      expected: null,
    },
    {
      name: "over three times the estimate",
      facts: { ...quiet, elapsedMinutes: 31, estimatedMinutes: 10 },
      expected: "overEstimate",
    },
  ];
  it("returns the consultation reason for each trigger and null otherwise", () => {
    const results = cases.map((testCase) => ({
      name: testCase.name,
      reason: operatorConsultationReasonOf(testCase.facts),
    }));
    expect(results).toEqual(
      cases.map((testCase) => ({
        name: testCase.name,
        reason: testCase.expected,
      })),
    );
  });
});

describe("nextStepToRun", () => {
  it("returns the first step not done, so an interrupted step starts again from its beginning", () => {
    const steps = [
      { id: "s1", status: "done" as const },
      { id: "s2", status: "waiting" as const },
      { id: "s3", status: "waiting" as const },
    ];
    expect(nextStepToRun(steps)?.id).toBe("s2");
  });
  it("returns null when every step is done or there are no steps", () => {
    expect(nextStepToRun([{ id: "s1", status: "done" }])).toBeNull();
    expect(nextStepToRun([])).toBeNull();
  });
});

describe("chooseEmployeeAiModel", () => {
  const base = {
    checkFailures: 0,
    operatorGuided: false,
    capReached: false,
    operatorSelected: null,
  };
  const cases = [
    {
      name: "first attempt uses gpt-6-luna",
      facts: base,
      expected: "gpt-6-luna",
    },
    {
      name: "one failed check still uses gpt-6-luna",
      facts: { ...base, checkFailures: 1 },
      expected: "gpt-6-luna",
    },
    {
      name: "three failed checks switch to gpt-6.1-terra",
      facts: { ...base, checkFailures: 3 },
      expected: "gpt-6.1-terra",
    },
    {
      name: "operator guided work uses claude-sonnet-5.6",
      facts: { ...base, operatorGuided: true },
      expected: "claude-sonnet-5.6",
    },
    {
      name: "monthly cap forces gpt-6-luna even when operator guided",
      facts: { ...base, operatorGuided: true, capReached: true },
      expected: "gpt-6-luna",
    },
    {
      name: "monthly cap forces gpt-6-luna even after failed checks",
      facts: { ...base, checkFailures: 5, capReached: true },
      expected: "gpt-6-luna",
    },
    {
      name: "operator selection overrides automatic rules",
      facts: { ...base, operatorSelected: "gpt-6.1-terra" },
      expected: "gpt-6.1-terra",
    },
    {
      name: "operator selection overrides operator guided rule",
      facts: {
        ...base,
        operatorGuided: true,
        operatorSelected: "gpt-6-luna",
      },
      expected: "gpt-6-luna",
    },
    {
      name: "monthly cap overrides operator selection",
      facts: {
        ...base,
        capReached: true,
        operatorSelected: "claude-sonnet-5.6",
      },
      expected: "gpt-6-luna",
    },
  ];
  it("chooses the model from failure count, operator guidance and the monthly cap", () => {
    expect(
      cases.map((testCase) => ({
        name: testCase.name,
        model: chooseEmployeeAiModel(testCase.facts),
      })),
    ).toEqual(
      cases.map((testCase) => ({
        name: testCase.name,
        model: testCase.expected,
      })),
    );
  });
});

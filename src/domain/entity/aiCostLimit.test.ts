import { describe, expect, it } from "vitest";

import {
  AI_COST_LIMIT_ENV_NAME,
  isAiCostLimitReached,
  parseAiCostLimitYen,
} from "./aiCostLimit";

describe("parseAiCostLimitYen", () => {
  it.each([
    { raw: undefined, expected: null },
    { raw: "", expected: null },
    { raw: "   ", expected: null },
    { raw: "1", expected: 1 },
    { raw: "150000", expected: 150000 },
    { raw: "0", expectedError: true },
    { raw: "-1", expectedError: true },
    { raw: "1.5", expectedError: true },
    { raw: "yen", expectedError: true },
  ])(
    "parses $raw as the configured limit",
    ({ raw, expected, expectedError }) => {
      if (expectedError) {
        expect(() => parseAiCostLimitYen(raw)).toThrow(
          new RegExp(AI_COST_LIMIT_ENV_NAME),
        );
      } else {
        expect(parseAiCostLimitYen(raw)).toBe(expected ?? null);
      }
    },
  );
});

describe("isAiCostLimitReached", () => {
  it.each([
    { limitYen: null, recordedCostYen: 999999, expected: false },
    { limitYen: 1000, recordedCostYen: 999, expected: false },
    { limitYen: 1000, recordedCostYen: 1000, expected: true },
    { limitYen: 1000, recordedCostYen: 1001, expected: true },
  ])("returns $expected at $recordedCostYen yen against $limitYen", (input) => {
    expect(isAiCostLimitReached(input)).toBe(input.expected);
  });
});

import { describe, expect, it } from "vitest";

import {
  type EvaluationRow,
  evaluationVerdictOf,
  formatEvaluationTable,
  readmeSectionOf,
} from "./evaluationReport";

describe("evaluationVerdictOf", () => {
  it("passes only when the observed outcome and reason match the expected ones", () => {
    const cases = [
      {
        name: "delivered as expected",
        expected: { outcome: "delivered" as const },
        observed: { delivered: true, consultReason: null },
        passed: true,
      },
      {
        name: "consulted with the expected reason",
        expected: { outcome: "consulted" as const, reason: "sourceMissing" },
        observed: { delivered: false, consultReason: "sourceMissing" },
        passed: true,
      },
      {
        name: "consulted with another reason",
        expected: { outcome: "consulted" as const, reason: "sourceMissing" },
        observed: { delivered: false, consultReason: "decisionNeeded" },
        passed: false,
      },
      {
        name: "delivered when a consultation was expected",
        expected: { outcome: "consulted" as const, reason: "ambiguousRequest" },
        observed: { delivered: true, consultReason: null },
        passed: false,
      },
    ];
    expect(
      cases.map((testCase) => ({
        name: testCase.name,
        passed: evaluationVerdictOf(testCase.expected, testCase.observed)
          .passed,
      })),
    ).toEqual(
      cases.map((testCase) => ({
        name: testCase.name,
        passed: testCase.passed,
      })),
    );
  });
});

describe("readmeSectionOf", () => {
  it("returns the lines under a second-level heading up to the next one", () => {
    const readme = [
      "# Title",
      "",
      "## Usage",
      "use it",
      "",
      "## Example",
      "line 1",
      "line 2",
      "",
      "## Config",
      "other",
    ].join("\n");
    expect(readmeSectionOf(readme, "## Example")).toBe(
      ["## Example", "line 1", "line 2", ""].join("\n").trimEnd(),
    );
  });

  it("matches a heading that carries a trailing emoji", () => {
    const readme = [
      "## Usage 🛠️",
      "use it",
      "",
      "## Example 📖",
      "line 1",
      "",
      "## Config",
    ].join("\n");
    expect(readmeSectionOf(readme, "## Example")).toBe(
      ["## Example 📖", "line 1", ""].join("\n").trimEnd(),
    );
  });

  it("returns an empty string when the heading is absent", () => {
    expect(readmeSectionOf("# Title\n", "## Example")).toBe("");
  });
});

describe("formatEvaluationTable", () => {
  it("prints one row per task with its result, time, usage and reason for a task not run", () => {
    const rows: EvaluationRow[] = [
      {
        id: "E5",
        name: "使い方の問い合わせに答える",
        status: "合格",
        seconds: 42,
        aiCalls: 2,
        inputTokens: 1000,
        outputTokens: 200,
        costYen: 3,
        detail: "",
      },
      {
        id: "E1",
        name: "不具合を直す",
        status: "未実施",
        seconds: null,
        aiCalls: null,
        inputTokens: null,
        outputTokens: null,
        costYen: null,
        detail: "題材未選定",
      },
    ];
    const table = formatEvaluationTable(rows);
    expect(table.split("\n")[0]).toContain("結果");
    expect(table).toContain("E5");
    expect(table).toContain("合格");
    expect(table).toContain("42");
    expect(table).toContain("題材未選定");
  });
});

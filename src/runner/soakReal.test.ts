import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  type RealSoakDependencies,
  type RealSoakState,
  readRealSoakRecords,
  runRealSoak,
} from "./soakReal";

const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

function newDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "soak-real-test-"));
  directories.push(directory);
  return directory;
}

function setup(input: {
  hours: number;
  durationSeconds: (index: number) => number;
  status?: (index: number) => "合格" | "不合格";
  costYen?: number | null;
  stopAfter?: number;
}) {
  const soakDirectory = newDirectory();
  let clockMs = Date.parse("2027-01-05T00:00:00.000Z");
  const state: RealSoakState = {
    startedAtMs: clockMs,
    hours: input.hours,
    model: "gpt-6-luna",
    employeeIds: ["employee-1", "employee-2"],
    taskIds: ["E2", "E5"],
  };
  const started: number[] = [];
  const dependencies: RealSoakDependencies = {
    soakDirectory,
    state,
    now: () => clockMs,
    runTask: async ({ index }) => {
      started.push(index);
      clockMs += input.durationSeconds(index) * 1000;
      return {
        status: input.status ? input.status(index) : "合格",
        inputTokens: 100,
        outputTokens: 20,
        costYen: input.costYen === undefined ? 3 : input.costYen,
        runDirectory: join(soakDirectory, "runs", String(index)),
      };
    },
    shouldStop: () =>
      input.stopAfter !== undefined && started.length >= input.stopAfter,
    log: () => undefined,
  };
  return { soakDirectory, dependencies, state, started };
}

describe("runRealSoak", () => {
  it("never runs two tasks of one employee at once and reports the gaps between them", async () => {
    const { dependencies, soakDirectory } = setup({
      hours: 0.1,
      durationSeconds: () => 60,
    });
    const summary = await runRealSoak(dependencies);
    const records = readRealSoakRecords(soakDirectory);
    expect(records.length).toBeGreaterThan(2);
    expect(summary.overlapViolations).toBe(0);
    expect(summary.mode).toBe("実");
    expect(summary.stoppedBy).toBe("deadline");
    expect(summary.maxGapSeconds).not.toBeNull();
    for (const employeeId of ["employee-1", "employee-2"]) {
      const own = records
        .filter((record) => record.employeeId === employeeId)
        .sort((left, right) => left.startedAtMs - right.startedAtMs);
      for (let position = 1; position < own.length; position += 1) {
        expect(own[position]?.startedAtMs).toBeGreaterThanOrEqual(
          own[position - 1]?.finishedAtMs ?? 0,
        );
      }
    }
  });

  it.each([
    {
      name: "a pass ratio and the cost at published price",
      status: (index: number) =>
        index % 2 === 0 ? ("合格" as const) : ("不合格" as const),
      costYen: 3,
      expectedPassRatio: 0.5,
      expectedCost: 3 * 4,
    },
    {
      name: "no cost when a price was not supplied",
      status: () => "合格" as const,
      costYen: null,
      expectedPassRatio: 1,
      expectedCost: null,
    },
  ])(
    "summarizes $name",
    async ({ status, costYen, expectedPassRatio, expectedCost }) => {
      const { dependencies, soakDirectory } = setup({
        hours: 1,
        durationSeconds: () => 60,
        status,
        costYen,
        stopAfter: 4,
      });
      const summary = await runRealSoak(dependencies);
      expect(readRealSoakRecords(soakDirectory)).toHaveLength(4);
      expect(summary.passRatio).toBe(expectedPassRatio);
      expect(summary.costYenAtPublishedPrice).toBe(expectedCost);
      expect(summary.secondsShareByModel).toEqual({ "gpt-6-luna": 1 });
    },
  );

  it("keeps the finished records when stopped and resumes from the next index", async () => {
    const first = setup({
      hours: 1,
      durationSeconds: () => 30,
      stopAfter: 3,
    });
    await runRealSoak(first.dependencies);
    expect(readRealSoakRecords(first.soakDirectory)).toHaveLength(3);

    const resumed = setup({
      hours: 1,
      durationSeconds: () => 30,
      stopAfter: 5,
    });
    const resumedDependencies = {
      ...resumed.dependencies,
      soakDirectory: first.soakDirectory,
    };
    const summary = await runRealSoak(resumedDependencies);
    const indices = readRealSoakRecords(first.soakDirectory).map(
      (record) => record.index,
    );
    expect(indices).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(summary.tasks).toBe(8);
  });
});

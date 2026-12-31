import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

export type RealSoakRecord = {
  index: number;
  employeeId: string;
  taskId: string;
  startedAtMs: number;
  finishedAtMs: number;
  status: "合格" | "不合格";
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
  costYen: number | null;
  runDirectory: string;
};

export type RealSoakTaskResult = Omit<
  RealSoakRecord,
  "index" | "employeeId" | "taskId" | "startedAtMs" | "finishedAtMs" | "model"
>;

export type RealSoakState = {
  startedAtMs: number;
  hours: number;
  model: string;
  employeeIds: string[];
  taskIds: string[];
};

export type RealSoakDependencies = {
  soakDirectory: string;
  state: RealSoakState;
  now: () => number;
  runTask: (input: {
    index: number;
    employeeId: string;
    taskId: string;
    runDirectory: string;
  }) => Promise<RealSoakTaskResult>;
  shouldStop: () => boolean;
  log: (line: string) => void;
};

export type RealSoakSummary = {
  mode: "実";
  hours: number;
  model: string;
  employees: number;
  tasks: number;
  passed: number;
  passRatio: number | null;
  overlapViolations: number;
  maxGapSeconds: number | null;
  averageGapSeconds: number | null;
  secondsByModel: Record<string, number>;
  secondsShareByModel: Record<string, number>;
  costYenAtPublishedPrice: number | null;
  stoppedBy: "deadline" | "stop" | "running";
};

const RECORDS_FILE = "records.jsonl";
const STATE_FILE = "state.json";
const MILLISECONDS_PER_HOUR = 3_600_000;

export function readRealSoakRecords(soakDirectory: string): RealSoakRecord[] {
  const path = join(soakDirectory, RECORDS_FILE);
  if (!existsSync(path)) {
    return [];
  }
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as RealSoakRecord);
}

export function readRealSoakState(soakDirectory: string): RealSoakState | null {
  const path = join(soakDirectory, STATE_FILE);
  if (!existsSync(path)) {
    return null;
  }
  return JSON.parse(readFileSync(path, "utf8")) as RealSoakState;
}

export function writeRealSoakState(
  soakDirectory: string,
  state: RealSoakState,
): void {
  mkdirSync(soakDirectory, { recursive: true });
  writeFileSync(
    join(soakDirectory, STATE_FILE),
    `${JSON.stringify(state, null, 2)}\n`,
  );
}

export function summarizeRealSoak(input: {
  records: RealSoakRecord[];
  hours: number;
  model: string;
  employeeIds: string[];
  stoppedBy: RealSoakSummary["stoppedBy"];
}): RealSoakSummary {
  const { records } = input;
  let overlapViolations = 0;
  const gaps: number[] = [];
  for (const employeeId of input.employeeIds) {
    const own = records
      .filter((record) => record.employeeId === employeeId)
      .sort((left, right) => left.startedAtMs - right.startedAtMs);
    for (let position = 1; position < own.length; position += 1) {
      const previous = own[position - 1];
      const current = own[position];
      if (!previous || !current) {
        continue;
      }
      if (current.startedAtMs < previous.finishedAtMs) {
        overlapViolations += 1;
      } else {
        gaps.push((current.startedAtMs - previous.finishedAtMs) / 1000);
      }
    }
  }
  const secondsByModel: Record<string, number> = {};
  for (const record of records) {
    secondsByModel[record.model] =
      (secondsByModel[record.model] ?? 0) +
      (record.finishedAtMs - record.startedAtMs) / 1000;
  }
  const totalSeconds = Object.values(secondsByModel).reduce(
    (total, seconds) => total + seconds,
    0,
  );
  const secondsShareByModel = Object.fromEntries(
    Object.entries(secondsByModel).map(([model, seconds]) => [
      model,
      totalSeconds === 0 ? 0 : seconds / totalSeconds,
    ]),
  );
  const passed = records.filter((record) => record.status === "合格").length;
  const costs = records.map((record) => record.costYen);
  return {
    mode: "実",
    hours: input.hours,
    model: input.model,
    employees: input.employeeIds.length,
    tasks: records.length,
    passed,
    passRatio: records.length === 0 ? null : passed / records.length,
    overlapViolations,
    maxGapSeconds: gaps.length === 0 ? null : Math.max(...gaps),
    averageGapSeconds:
      gaps.length === 0
        ? null
        : gaps.reduce((total, gap) => total + gap, 0) / gaps.length,
    secondsByModel,
    secondsShareByModel,
    costYenAtPublishedPrice: costs.some((cost) => cost === null)
      ? null
      : costs.reduce<number>((total, cost) => total + (cost ?? 0), 0),
    stoppedBy: input.stoppedBy,
  };
}

export async function runRealSoak(
  deps: RealSoakDependencies,
): Promise<RealSoakSummary> {
  mkdirSync(deps.soakDirectory, { recursive: true });
  writeRealSoakState(deps.soakDirectory, deps.state);
  const recordsPath = join(deps.soakDirectory, RECORDS_FILE);
  let nextIndex = readRealSoakRecords(deps.soakDirectory).reduce(
    (highest, record) => Math.max(highest, record.index + 1),
    0,
  );
  const deadlineMs =
    deps.state.startedAtMs + deps.state.hours * MILLISECONDS_PER_HOUR;
  let stoppedBy: RealSoakSummary["stoppedBy"] = "running";

  const laneLoop = async (employeeId: string): Promise<void> => {
    for (;;) {
      if (deps.shouldStop()) {
        stoppedBy = "stop";
        return;
      }
      if (deps.now() >= deadlineMs) {
        stoppedBy = "deadline";
        return;
      }
      const index = nextIndex;
      nextIndex += 1;
      const taskId =
        deps.state.taskIds[index % deps.state.taskIds.length] ?? "";
      const runDirectory = join(deps.soakDirectory, "runs", String(index));
      const startedAtMs = deps.now();
      const result = await deps.runTask({
        index,
        employeeId,
        taskId,
        runDirectory,
      });
      const record: RealSoakRecord = {
        index,
        employeeId,
        taskId,
        startedAtMs,
        finishedAtMs: deps.now(),
        model: deps.state.model,
        ...result,
      };
      appendFileSync(recordsPath, `${JSON.stringify(record)}\n`);
      deps.log(
        `${employeeId} ${taskId} ${record.status} ${(record.finishedAtMs - startedAtMs) / 1000}s`,
      );
    }
  };

  await Promise.all(deps.state.employeeIds.map((id) => laneLoop(id)));
  return summarizeRealSoak({
    records: readRealSoakRecords(deps.soakDirectory),
    hours: deps.state.hours,
    model: deps.state.model,
    employeeIds: deps.state.employeeIds,
    stoppedBy,
  });
}

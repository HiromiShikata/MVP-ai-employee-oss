import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  employeeAiPricesOf,
  flatPricesOf,
} from "@/adapter/ai/employeeAiPriceFile";
import { ScriptedEmployeeAiModel } from "@/adapter/ai/scriptedEmployeeAiModel";
import { ConsoleMailer } from "@/adapter/mail/consoleMailer";
import {
  EMPLOYEE_AI_MODEL_NAMES,
  type EmployeeAiModelName,
} from "@/domain/entity/employeeAiModel";
import type { EmployeeAiRequest } from "@/domain/usecase/adapter-interface/employeeAiModel";
import type {
  TaskWorkspace,
  TaskWorkspaceFactory,
} from "@/domain/usecase/adapter-interface/taskWorkspace";
import {
  InMemoryTaskRunnerRepository,
  seedTaskRunnerWorld,
  TestTaskRunnerClock,
} from "@/domain/usecase/taskRunnerTestDoubles";
import {
  type EmployeeRunnerDependencies,
  runEmployeeLoop,
  WORKSPACE_SNAPSHOT_COMMAND,
} from "./employeeRunnerLoop";
import { InProcessRunnerGateway } from "./inProcessRunnerGateway";
import type { RunnerClaimedTask } from "./runnerGateway";
import {
  type RealSoakState,
  type RealSoakTaskResult,
  readRealSoakState,
  runRealSoak,
} from "./soakReal";
import {
  type SoakSummary,
  simulatedCommandResultOf,
  summarizeSoak,
  type YenPrices,
} from "./soakReport";
import type { TaskPipeline } from "./taskPipelines";

const SOAK_TENANT_ID = "soak-tenant";
const SOAK_EMPLOYEE_IDS = ["soak-employee-1", "soak-employee-2"];
const SOAK_START_AT = "2027-01-05T00:00:00.000Z";
const TASKS_PER_EMPLOYEE_PER_HOUR = 4;
const SECONDS_PER_AI_CALL = 90;
const IDLE_GAP_MINUTES = 5;
const CHECK_COMMAND = ["npm", "test"] as const;

type TaskInterval = { employeeId: string; startMs: number; endMs: number };

export type SoakReport = SoakSummary & {
  mode: "模擬";
  hours: number;
  tasks: number;
  delivered: number;
  held: number;
  simulated: true;
  checkMode: "simulated-pass";
  modelTokens: Record<string, { input: number; output: number }>;
};

const planReply = JSON.stringify({
  ambiguous: false,
  decisionNeeded: null,
  estimatedMinutes: 30,
  steps: [{ kind: "work", instruction: "apply the requested change" }],
});
const reviewReply = JSON.stringify({ passed: true, findings: [] });

function replyFor(request: EmployeeAiRequest): string {
  if (request.purpose === "plan") {
    return planReply;
  }
  if (request.purpose === "review") {
    return reviewReply;
  }
  return "changed the file";
}

function countOverlaps(intervals: readonly TaskInterval[]): number {
  let violations = 0;
  for (let index = 0; index < intervals.length; index += 1) {
    for (let other = index + 1; other < intervals.length; other += 1) {
      const left = intervals[index];
      const right = intervals[other];
      if (
        left &&
        right &&
        left.employeeId !== right.employeeId &&
        left.startMs < right.endMs &&
        right.startMs < left.endMs
      ) {
        violations += 1;
      }
    }
  }
  return violations;
}

function maxGapSecondsOf(intervals: readonly TaskInterval[]): number {
  let maxGapMs = 0;
  for (const employeeId of SOAK_EMPLOYEE_IDS) {
    const own = intervals
      .filter((interval) => interval.employeeId === employeeId)
      .sort((left, right) => left.startMs - right.startMs);
    for (let index = 1; index < own.length; index += 1) {
      const previous = own[index - 1];
      const current = own[index];
      if (previous && current) {
        maxGapMs = Math.max(maxGapMs, current.startMs - previous.endMs);
      }
    }
  }
  return maxGapMs / 1000;
}

async function runSoak(
  hours: number,
  prices: YenPrices | null,
): Promise<SoakReport> {
  const clock = new TestTaskRunnerClock(new Date(SOAK_START_AT));
  const repository = new InMemoryTaskRunnerRepository();
  const modelSeconds: Record<string, number> = {};
  const intervals: TaskInterval[] = [];
  const taskCount = hours * TASKS_PER_EMPLOYEE_PER_HOUR;
  let lastAiCallEndMs = clock.now().getTime();
  let openInterval: { employeeId: string; startMs: number } | null = null;

  for (const employeeId of SOAK_EMPLOYEE_IDS) {
    seedTaskRunnerWorld(repository, {
      tenantId: SOAK_TENANT_ID,
      employeeId,
      taskIds: Array.from(
        { length: taskCount },
        (_, index) => `${employeeId}-task-${index + 1}`,
      ),
    });
  }

  let workCalls = 0;
  const handler = (request: EmployeeAiRequest): string => {
    clock.advanceMinutes(SECONDS_PER_AI_CALL / 60);
    lastAiCallEndMs = clock.now().getTime();
    modelSeconds[request.modelName] =
      (modelSeconds[request.modelName] ?? 0) + SECONDS_PER_AI_CALL;
    if (request.purpose === "work") {
      workCalls += 1;
    }
    return replyFor(request);
  };
  const scripted = new ScriptedEmployeeAiModel(handler, 0);
  const models = Object.fromEntries(
    EMPLOYEE_AI_MODEL_NAMES.map((name) => [name, scripted]),
  ) as Record<EmployeeAiModelName, ScriptedEmployeeAiModel>;

  let sequence = 0;
  const newId = () => {
    sequence += 1;
    return `soak-id-${sequence}`;
  };

  class SoakRunnerGateway extends InProcessRunnerGateway {
    public override isAiCallAllowed(tenantId: string): Promise<boolean> {
      return super.isAiCallAllowed(tenantId);
    }

    public override holdWorkingTaskForAiCostLimit(
      tenantId: string,
      employeeId: string,
    ): Promise<void> {
      return super.holdWorkingTaskForAiCostLimit(tenantId, employeeId);
    }

    public override async claimNextTask(
      tenantId: string,
      employeeId: string,
    ): Promise<RunnerClaimedTask | null> {
      clock.advanceMinutes(IDLE_GAP_MINUTES);
      const claimed = await super.claimNextTask(tenantId, employeeId);
      if (openInterval) {
        intervals.push({
          employeeId: openInterval.employeeId,
          startMs: openInterval.startMs,
          endMs: lastAiCallEndMs,
        });
        openInterval = null;
      }
      if (claimed) {
        openInterval = { employeeId, startMs: clock.now().getTime() };
      }
      return claimed;
    }
  }

  const gateway = new SoakRunnerGateway({
    repository,
    tasks: repository,
    now: clock.now,
    newId,
    tenantBenefits: repository,
    operatorNoticeMailer: new ConsoleMailer(),
    operatorEmail: null,
  });
  const simulatedWorkspace = async (): Promise<TaskWorkspace> => ({
    directory: "/simulated/workspace",
    run: async (argv: readonly string[]) =>
      simulatedCommandResultOf(argv, WORKSPACE_SNAPSHOT_COMMAND, workCalls),
    readBaselineSnapshot: async () => null,
    saveBaselineSnapshot: async () => undefined,
    remove: async () => undefined,
  });
  const workspaces: TaskWorkspaceFactory = {
    create: simulatedWorkspace,
    open: simulatedWorkspace,
  };
  const pipeline: TaskPipeline = {
    kind: "engineer",
    taskTypeId: "task-type-engineer",
    checkCommand: CHECK_COMMAND,
  };
  const outcomes: { delivered: string[]; held: string[] }[] = [];
  for (const employeeId of SOAK_EMPLOYEE_IDS) {
    const dependencies: EmployeeRunnerDependencies = {
      gateway,
      models,
      workspaces,
      pipelines: [pipeline],
      now: clock.now,
      log: (line) =>
        process.env.SOAK_LOG === "1" ? console.error(line) : undefined,
    };
    outcomes.push(
      await runEmployeeLoop(dependencies, {
        tenantId: SOAK_TENANT_ID,
        employeeId,
      }),
    );
  }

  const delivered = outcomes.reduce(
    (total, outcome) => total + outcome.delivered.length,
    0,
  );
  const held = outcomes.reduce(
    (total, outcome) => total + outcome.held.length,
    0,
  );
  const modelTokens: Record<string, { input: number; output: number }> = {};
  for (const usage of repository.aiUsages) {
    const current = modelTokens[usage.model] ?? { input: 0, output: 0 };
    modelTokens[usage.model] = {
      input: current.input + usage.inputTokens,
      output: current.output + usage.outputTokens,
    };
  }
  const summary = summarizeSoak({
    delivered,
    held,
    overlapViolations: countOverlaps(intervals),
    maxGapSeconds: maxGapSecondsOf(intervals),
    modelSeconds,
    modelTokens,
    pricesYenPerMillionTokens: prices,
  });
  return {
    ...summary,
    mode: "模擬",
    hours,
    tasks: taskCount * SOAK_EMPLOYEE_IDS.length,
    delivered,
    held,
    simulated: true,
    checkMode: "simulated-pass",
    modelTokens,
  };
}

function argumentValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const EVALUATION_TASKS_PATH = resolve("evaluation", "tasks.json");
const EVALUATION_SCRIPT = "src/runner/evaluate.ts";

function runnableEvaluationTaskIds(): string[] {
  const tasks = JSON.parse(readFileSync(EVALUATION_TASKS_PATH, "utf8")) as {
    id: string;
    runnable: boolean;
  }[];
  return tasks.filter((task) => task.runnable).map((task) => task.id);
}

function runEvaluationTask(input: {
  model: string;
  taskId: string;
  runDirectory: string;
  pricesPath: string | undefined;
}): Promise<RealSoakTaskResult> {
  return new Promise((done) => {
    const args = [
      "--tsconfig",
      "tsconfig.web.json",
      EVALUATION_SCRIPT,
      "--model",
      input.model,
      "--task",
      input.taskId,
      "--run-dir",
      input.runDirectory,
      ...(input.pricesPath ? ["--prices", input.pricesPath] : []),
    ];
    const child = spawn(resolve("node_modules", ".bin", "tsx"), args, {
      env: { ...process.env, ENVIRONMENT: "local" },
      stdio: ["ignore", "ignore", "ignore"],
    });
    child.on("close", () => {
      const resultPath = join(input.runDirectory, input.taskId, "result.json");
      if (!existsSync(resultPath)) {
        done({
          status: "不合格",
          inputTokens: null,
          outputTokens: null,
          costYen: null,
          runDirectory: input.runDirectory,
        });
        return;
      }
      const result = JSON.parse(readFileSync(resultPath, "utf8")) as {
        status: "合格" | "不合格";
        inputTokens: number;
        outputTokens: number;
        costYen: number | null;
      };
      done({
        status: result.status,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        costYen: result.costYen,
        runDirectory: input.runDirectory,
      });
    });
  });
}

async function mainReal(): Promise<void> {
  const soakDirectory = resolve(
    argumentValue("--dir") ??
      join(
        "evaluation",
        "soak",
        `real-${new Date().toISOString().replace(/[-:.]/g, "")}`,
      ),
  );
  if (process.env.ENVIRONMENT !== "local") {
    throw new Error("--real は ENVIRONMENT=local のときだけ実行します");
  }
  const existing = readRealSoakState(soakDirectory);
  const hoursArgument = argumentValue("--hours");
  const state: RealSoakState = existing ?? {
    startedAtMs: Date.now(),
    hours: Number(hoursArgument),
    model: argumentValue("--model") ?? "gpt-6-luna",
    employeeIds: ["soak-employee-1", "soak-employee-2"],
    taskIds: runnableEvaluationTaskIds(),
  };
  if (!Number.isFinite(state.hours) || state.hours <= 0) {
    throw new Error("--hours には 0 より大きい数を指定する");
  }
  const pricesPath = argumentValue("--prices");
  let stopRequested = false;
  process.once("SIGINT", () => {
    stopRequested = true;
    console.error("止めます。終わっている仕事の記録は残ります。");
  });
  const summary = await runRealSoak({
    soakDirectory,
    state,
    now: () => Date.now(),
    shouldStop: () => stopRequested,
    log: (line) => console.error(line),
    runTask: ({ taskId, runDirectory }) =>
      runEvaluationTask({
        model: state.model,
        taskId,
        runDirectory,
        pricesPath,
      }),
  });
  console.log(JSON.stringify({ ...summary, soakDirectory }, null, 2));
}

async function main(): Promise<void> {
  if (process.argv.includes("--real")) {
    await mainReal();
    return;
  }
  const hours = Number(argumentValue("--hours"));
  if (!Number.isInteger(hours) || hours <= 0) {
    throw new Error("--hours には 1 以上の整数を指定する");
  }
  const pricesPath = argumentValue("--prices");
  const prices = pricesPath
    ? flatPricesOf(employeeAiPricesOf(pricesPath))
    : null;
  const report = await runSoak(hours, prices);
  console.log(JSON.stringify(report, null, 2));
}

void main();

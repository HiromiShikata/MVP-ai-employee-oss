import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ScriptedEmployeeAiModel } from "@/adapter/ai/scriptedEmployeeAiModel";
import type { EmployeeAiModelName } from "@/domain/entity/employeeAiModel";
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
  claimNextTask,
  finishTaskStepRun,
  planTaskSteps,
  startTaskStepRun,
} from "@/domain/usecase/taskRunnerUseCase";
import {
  type EmployeeRunnerDependencies,
  runEmployeeLoop,
  WORKSPACE_SNAPSHOT_COMMAND,
} from "./employeeRunnerLoop";
import { InProcessRunnerGateway } from "./inProcessRunnerGateway";
import type { TaskPipeline } from "./taskPipelines";

const tenantId = "tenant-a";

function sameCommand(
  argv: readonly string[],
  expected: readonly string[],
): boolean {
  return JSON.stringify(argv) === JSON.stringify(expected);
}
const employeeId = "employee-1";
const engineerPipeline: TaskPipeline = {
  kind: "engineer",
  taskTypeId: "task-type-engineer",
  checkCommand: ["npm", "test"],
};

type Behaviour = {
  plan?: (request: EmployeeAiRequest) => string;
  work?: (request: EmployeeAiRequest) => string | Promise<string>;
  review?: (request: EmployeeAiRequest) => string;
  checkExitCode?: () => number;
  changesFiles?: boolean;
  clock?: TestTaskRunnerClock;
  minutesPerWorkCall?: number;
};

const passingPlan = () =>
  JSON.stringify({
    ambiguous: false,
    decisionNeeded: null,
    estimatedMinutes: 30,
    steps: [{ kind: "work", instruction: "fix the failing check" }],
  });
const passingReview = () => JSON.stringify({ passed: true, findings: [] });

type WorldOptions = {
  capYen?: number;
  pipeline?: TaskPipeline;
  workspace?: TaskWorkspace;
};

function buildWorld(
  taskIds: string[],
  behaviour: Behaviour,
  options: WorldOptions = {},
) {
  const clock =
    behaviour.clock ??
    new TestTaskRunnerClock(new Date("2027-01-05T00:00:00.000Z"));
  const repository = new InMemoryTaskRunnerRepository();
  seedTaskRunnerWorld(repository, { tenantId, employeeId, taskIds });
  if (options.capYen !== undefined) {
    repository.budgets.set(tenantId, {
      tenantId,
      monthlyCapYen: options.capYen,
      benefitProgram: "none",
    });
  }
  const calls: {
    modelName: EmployeeAiModelName;
    purpose: string;
    prompt: string;
  }[] = [];
  let workCalls = 0;
  const handler = async (request: EmployeeAiRequest): Promise<string> => {
    calls.push({
      modelName: request.modelName,
      purpose: request.purpose,
      prompt: request.prompt,
    });
    if (request.purpose === "plan") {
      return (behaviour.plan ?? (() => passingPlan()))(request);
    }
    if (request.purpose === "review") {
      return (behaviour.review ?? (() => passingReview()))(request);
    }
    if (behaviour.minutesPerWorkCall) {
      clock.advanceMinutes(behaviour.minutesPerWorkCall);
    }
    if (behaviour.changesFiles !== false) {
      workCalls += 1;
    }
    return (behaviour.work ?? (() => "changed the file"))(request);
  };
  const scripted = new ScriptedEmployeeAiModel(handler, 1);
  const models: EmployeeRunnerDependencies["models"] = {
    "gpt-6-luna": scripted,
    "gpt-6.1-terra": scripted,
    "claude-sonnet-5.6": scripted,
    scripted,
  };
  let sequence = 0;
  const newId = () => {
    sequence += 1;
    return `id-${sequence}`;
  };
  const gateway = new InProcessRunnerGateway({
    repository,
    now: clock.now,
    newId,
  });
  const workspaces: TaskWorkspaceFactory = {
    create: async (): Promise<TaskWorkspace> =>
      options.workspace ?? {
        directory: "/work/fake",
        run: async (argv: readonly string[]) =>
          sameCommand(argv, WORKSPACE_SNAPSHOT_COMMAND)
            ? { exitCode: 0, output: `snapshot-${workCalls}` }
            : {
                exitCode: behaviour.checkExitCode?.() ?? 0,
                output: "check output",
              },
        remove: async () => undefined,
      },
  };
  const dependencies: EmployeeRunnerDependencies = {
    gateway,
    models,
    workspaces,
    pipelines: [options.pipeline ?? engineerPipeline],
    now: clock.now,
    log: () => undefined,
  };
  return { repository, clock, calls, dependencies };
}

describe("runEmployeeLoop change check", () => {
  it("holds a task whose work step changed no file, instead of delivering it", async () => {
    const world = buildWorld(["task-1"], { changesFiles: false });
    const outcome = await runEmployeeLoop(world.dependencies, {
      tenantId,
      employeeId,
    });
    expect(outcome).toEqual({ delivered: [], held: ["task-1"] });
    expect(world.repository.consultations[0]?.reason).toBe(
      "repeatedCheckFailure",
    );
  });
});

describe("runEmployeeLoop", () => {
  it("takes a task, plans it, does the work, checks it, delivers it and then stops when idle", async () => {
    const world = buildWorld(["task-1"], {});
    const outcome = await runEmployeeLoop(world.dependencies, {
      tenantId,
      employeeId,
    });
    expect(outcome).toEqual({ delivered: ["task-1"], held: [] });
    expect(world.repository.tasks.get("task-1")?.status).toBe("delivered");
    expect(
      [...world.repository.results.values()].map((result) => result.status),
    ).toEqual(["delivered"]);
    expect(world.calls.map((call) => call.purpose)).toEqual([
      "plan",
      "work",
      "review",
    ]);
    expect(world.repository.aiUsages.map((usage) => usage.model)).toEqual([
      "gpt-6-luna",
      "gpt-6-luna",
      "gpt-6-luna",
    ]);
  });

  it("restarts an interrupted step from its beginning and keeps the unfinished run", async () => {
    const world = buildWorld(["task-1"], {});
    const claimed = await claimNextTask(
      {
        repository: world.repository,
        now: world.clock.now,
        newId: () => `seed-${world.repository.stepRuns.size}-${Math.random()}`,
      },
      { tenantId, employeeId },
    );
    expect(claimed?.task.id).toBe("task-1");
    const deps = {
      repository: world.repository,
      now: world.clock.now,
      newId: () => `seed-${Math.random()}`,
    };
    const steps = await planTaskSteps(deps, {
      tenantId,
      taskId: "task-1",
      estimatedMinutes: 30,
      steps: [
        { kind: "work", instruction: "fix" },
        { kind: "check", instruction: "check" },
        { kind: "deliver", instruction: "deliver" },
      ],
    });
    const workStep = steps[0];
    const checkStep = steps[1];
    if (!workStep || !checkStep) {
      throw new Error("steps were not planned");
    }
    const workRun = await startTaskStepRun(deps, {
      tenantId,
      taskStepId: workStep.id,
    });
    await finishTaskStepRun(deps, {
      tenantId,
      taskStepRunId: workRun.id,
      outcome: "passed",
      result: "changed the file",
      error: null,
      usages: [],
    });
    await startTaskStepRun(deps, { tenantId, taskStepId: checkStep.id });

    const outcome = await runEmployeeLoop(world.dependencies, {
      tenantId,
      employeeId,
    });
    expect(outcome.delivered).toEqual(["task-1"]);
    expect(world.calls.map((call) => call.purpose)).toEqual([
      "review",
      "work",
      "review",
    ]);
    const checkRuns = await world.repository.listStepRuns(
      tenantId,
      checkStep.id,
    );
    expect(checkRuns.map((run) => run.result)).toEqual([
      null,
      "failed",
      "passed",
    ]);
  });

  it("holds a task after three errors of the same step and takes the next task without waiting", async () => {
    const world = buildWorld(["task-1", "task-2"], {
      work: (request) => {
        if (request.prompt.includes("task-1")) {
          throw new Error("upstream 500");
        }
        return "changed the file";
      },
    });
    const outcome = await runEmployeeLoop(world.dependencies, {
      tenantId,
      employeeId,
    });
    expect(outcome).toEqual({ delivered: ["task-2"], held: ["task-1"] });
    expect(world.repository.tasks.get("task-1")).toMatchObject({
      status: "held",
      heldReason: "operatorConsultation",
    });
    expect(world.repository.consultations.map((item) => item.reason)).toEqual([
      "repeatedStepFailure",
    ]);
    const workStep = [...world.repository.steps.values()].find(
      (step) => step.taskId === "task-1" && step.kind === "work",
    );
    const failedRuns = await world.repository.listStepRuns(
      tenantId,
      workStep?.id ?? "",
    );
    expect(failedRuns.map((run) => run.error)).toEqual([
      "upstream 500",
      "upstream 500",
      "upstream 500",
    ]);
  });

  it("holds a task whose work ran past three times its estimate", async () => {
    const clock = new TestTaskRunnerClock(new Date("2027-01-05T00:00:00.000Z"));
    const world = buildWorld(["task-1"], { clock, minutesPerWorkCall: 91 });
    const outcome = await runEmployeeLoop(world.dependencies, {
      tenantId,
      employeeId,
    });
    expect(outcome).toEqual({ delivered: [], held: ["task-1"] });
    expect(world.repository.consultations.map((item) => item.reason)).toEqual([
      "overEstimate",
    ]);
    expect(world.calls.map((call) => call.purpose)).toEqual(["plan", "work"]);
  });

  it("holds an ambiguous request before doing any work", async () => {
    const world = buildWorld(["task-1"], {
      plan: () =>
        JSON.stringify({
          ambiguous: true,
          decisionNeeded: null,
          estimatedMinutes: 30,
          steps: [{ kind: "work", instruction: "x" }],
        }),
    });
    const outcome = await runEmployeeLoop(world.dependencies, {
      tenantId,
      employeeId,
    });
    expect(outcome).toEqual({ delivered: [], held: ["task-1"] });
    expect(world.repository.consultations.map((item) => item.reason)).toEqual([
      "ambiguousRequest",
    ]);
    expect(world.calls.map((call) => call.purpose)).toEqual(["plan"]);
  });

  it("uses gpt-6.1-terra after three rejected checks and still delivers", async () => {
    let reviewCount = 0;
    const world = buildWorld(["task-1"], {
      review: () => {
        reviewCount += 1;
        return reviewCount <= 3
          ? JSON.stringify({
              passed: false,
              findings: [{ body: "the check still fails", line: 3 }],
            })
          : passingReview();
      },
    });
    const outcome = await runEmployeeLoop(world.dependencies, {
      tenantId,
      employeeId,
    });
    expect(outcome.delivered).toEqual(["task-1"]);
    const workModels = world.calls
      .filter((call) => call.purpose === "work")
      .map((call) => call.modelName);
    expect(workModels).toEqual([
      "gpt-6-luna",
      "gpt-6-luna",
      "gpt-6-luna",
      "gpt-6.1-terra",
    ]);
    const workPrompts = world.calls
      .filter((call) => call.purpose === "work")
      .map((call) => call.prompt);
    expect(workPrompts[1]).toContain("the check still fails");
  });

  it("switches to gpt-6-luna for the rest of the month once the cap is reached, and the work still delivers", async () => {
    const world = buildWorld(
      ["task-1"],
      {
        plan: () => passingPlan(),
      },
      { capYen: 69000 },
    );
    const seedRun = {
      id: "seed-run",
      tenantId,
      taskStepId: "seed-step",
      startedAt: "2027-01-04T12:00:00.000Z",
      endedAt: "2027-01-04T12:01:00.000Z",
      result: "passed" as const,
      output: "",
      error: null,
    };
    world.repository.stepRuns.set(seedRun.id, seedRun);
    await world.repository.insertAiUsage({
      id: "seed-usage",
      tenantId,
      taskStepRunId: seedRun.id,
      model: "gpt-6-luna",
      inputTokens: 1,
      outputTokens: 1,
      costYen: 68999,
    });
    const guided = world.repository.tasks.get("task-1");
    if (!guided) {
      throw new Error("task-1 was not seeded");
    }
    world.repository.tasks.set("task-1", { ...guided, operatorGuided: true });
    const outcome = await runEmployeeLoop(world.dependencies, {
      tenantId,
      employeeId,
    });
    expect(outcome.delivered).toEqual(["task-1"]);
    expect(world.calls.map((call) => call.modelName)).toEqual([
      "claude-sonnet-5.6",
      "gpt-6-luna",
      "gpt-6-luna",
    ]);
  });

  describe("mutation check", () => {
    function fileWorkspace(
      directory: string,
      failingWhenBroken: boolean,
    ): TaskWorkspace {
      return {
        directory,
        run: async (argv: readonly string[]) => {
          const content = readFileSync(join(directory, "value.txt"), "utf8");
          if (sameCommand(argv, WORKSPACE_SNAPSHOT_COMMAND)) {
            return { exitCode: 0, output: content };
          }
          const broken = failingWhenBroken && content.includes("BROKEN");
          return {
            exitCode: broken ? 1 : 0,
            output: broken ? "value is broken" : "",
          };
        },
        remove: async () => undefined,
      };
    }
    const mutationPipeline: TaskPipeline = {
      kind: "engineer",
      taskTypeId: "task-type-engineer",
      checkCommand: ["npm", "test"],
      mutation: {
        file: "value.txt",
        find: "value = ok",
        replace: "value = BROKEN",
      },
    };

    it("delivers when the check fails on the broken copy, and restores the file", async () => {
      const directory = mkdtempSync(join(tmpdir(), "mutation-check-"));
      try {
        writeFileSync(join(directory, "value.txt"), "value = ok");
        const world = buildWorld(
          ["task-1"],
          {
            work: () => {
              writeFileSync(join(directory, "value.txt"), "value = ok 2");
              return "changed the file";
            },
          },
          {
            pipeline: mutationPipeline,
            workspace: fileWorkspace(directory, true),
          },
        );
        const outcome = await runEmployeeLoop(world.dependencies, {
          tenantId,
          employeeId,
        });
        expect(outcome.delivered).toEqual(["task-1"]);
        expect(readFileSync(join(directory, "value.txt"), "utf8")).toBe(
          "value = ok 2",
        );
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    });

    it("holds the task when a check never catches the broken copy", async () => {
      const directory = mkdtempSync(join(tmpdir(), "mutation-check-"));
      try {
        writeFileSync(join(directory, "value.txt"), "value = ok");
        const world = buildWorld(
          ["task-1"],
          {},
          {
            pipeline: mutationPipeline,
            workspace: fileWorkspace(directory, false),
          },
        );
        const outcome = await runEmployeeLoop(world.dependencies, {
          tenantId,
          employeeId,
        });
        expect(outcome).toEqual({ delivered: [], held: ["task-1"] });
        expect(
          world.repository.consultations.map((item) => item.reason),
        ).toEqual(["repeatedCheckFailure"]);
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    });
  });
});

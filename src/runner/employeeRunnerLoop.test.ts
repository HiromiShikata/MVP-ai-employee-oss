import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { ScriptedEmployeeAiModel } from "@/adapter/ai/scriptedEmployeeAiModel";
import type { Actor } from "@/domain/entity/actor";
import type { EmployeeAiModelName } from "@/domain/entity/employeeAiModel";
import type { TaskResultRevisionRequest } from "@/domain/entity/taskResultRevisionRequest";
import type { EmployeeAiRequest } from "@/domain/usecase/adapter-interface/employeeAiModel";
import type {
  TaskWorkspace,
  TaskWorkspaceFactory,
} from "@/domain/usecase/adapter-interface/taskWorkspace";
import { OperatorConsultationAnswerUseCase } from "@/domain/usecase/operatorConsultationAnswerUseCase";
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
import * as employeeRunnerLoopModule from "./employeeRunnerLoop";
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
const execFileAsync = promisify(execFile);
const engineerPipeline: TaskPipeline = {
  kind: "engineer",
  taskTypeId: "task-type-engineer",
  checkCommand: ["npm", "test"],
};

type Behaviour = {
  plan?: (request: EmployeeAiRequest) => string;
  work?: (request: EmployeeAiRequest) => string | Promise<string>;
  cancel?: (request: EmployeeAiRequest) => void;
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
  selectedAiModel?: string | null;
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
      benefitProgram: "venueHalfMonthly",
      startMonth: "2027-01",
      endMonth: "2027-03",
    });
  }
  if (options.selectedAiModel !== undefined) {
    (
      repository as unknown as {
        findEmployeeSelectedAiModel: (
          tenantId: string,
          employeeId: string,
        ) => Promise<string | null>;
      }
    ).findEmployeeSelectedAiModel = async () => options.selectedAiModel ?? null;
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
    behaviour.cancel?.(request);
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
    tasks: repository,
    now: clock.now,
    newId,
    tenantBenefits: repository,
    operatorNoticeMailer: {
      sendOperatorNotice: async () => undefined,
    },
    operatorEmail: null,
  });
  const fakeWorkspace = async (): Promise<TaskWorkspace> =>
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
      readBaselineSnapshot: async () => null,
      saveBaselineSnapshot: async () => undefined,
    };
  const workspaces: TaskWorkspaceFactory = {
    create: fakeWorkspace,
    open: fakeWorkspace,
  };
  const dependencies: EmployeeRunnerDependencies = {
    gateway,
    models,
    workspaces,
    pipelines: [options.pipeline ?? engineerPipeline],
    now: clock.now,
    log: () => undefined,
    archiveWorkspaces: true,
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
  it("uses the operator-selected model for every AI call", async () => {
    const world = buildWorld(
      ["task-1"],
      {},
      { selectedAiModel: "gpt-6.1-terra" },
    );

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-1"], held: [] });
    expect(world.calls.map((call) => call.modelName)).toEqual([
      "gpt-6.1-terra",
      "gpt-6.1-terra",
      "gpt-6.1-terra",
    ]);
  });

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
      heldReason: "operator_consultation",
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

  it("holds an ambiguous request with its readings before doing any work", async () => {
    const world = buildWorld(["task-1"], {
      plan: () =>
        JSON.stringify({
          ambiguous: true,
          readings: ["ボタンの色を直す", "ボタンの動作を直す"],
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
    expect(world.repository.consultationMessages[0]?.body).toContain(
      "1) ボタンの色を直す 2) ボタンの動作を直す",
    );
    expect(world.calls.map((call) => call.purpose)).toEqual(["plan"]);
    expect(world.repository.planningAiUsages).toEqual([
      expect.objectContaining({
        taskId: "task-1",
        model: "gpt-6-luna",
        costYen: 1,
      }),
    ]);
  });

  it("does not hold a request as ambiguous with fewer than two readings, and counts it as a failure after one re-ask", async () => {
    const world = buildWorld(["task-1"], {
      plan: () =>
        JSON.stringify({
          ambiguous: true,
          readings: ["ボタンの色を直す"],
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
      "repeatedStepFailure",
    ]);
    const planCalls = world.calls.filter((call) => call.purpose === "plan");
    expect(planCalls).toHaveLength(2);
    expect(planCalls[1]?.prompt).toContain("前回の応答は形が違いました");
    expect(world.repository.consultationMessages[0]?.body).toContain(
      "readings が 2 つ以上ありません",
    );
  });

  it("asks a shape-broken plan once more and delivers when the second reply has the shape", async () => {
    let planCount = 0;
    const world = buildWorld(["task-1"], {
      plan: () => {
        planCount += 1;
        return planCount === 1
          ? JSON.stringify({ ambiguous: false, steps: [] })
          : passingPlan();
      },
    });
    const outcome = await runEmployeeLoop(world.dependencies, {
      tenantId,
      employeeId,
    });
    expect(outcome.delivered).toEqual(["task-1"]);
    const planCalls = world.calls.filter((call) => call.purpose === "plan");
    expect(planCalls).toHaveLength(2);
    expect(planCalls[1]?.prompt).toContain("前回の応答は形が違いました");
  });

  it("keeps the raw replies of a review that breaks its shape twice in the failed step run", async () => {
    const world = buildWorld(["task-1"], {
      review: () => "not a json reply",
    });
    await runEmployeeLoop(world.dependencies, { tenantId, employeeId });
    const failedRuns = [...world.repository.stepRuns.values()].filter(
      (run) => run.result === "failed" && run.error !== null,
    );
    expect(failedRuns.length).toBeGreaterThan(0);
    expect(failedRuns[0]?.error).toContain("1 回目の返事: not a json reply");
    expect(failedRuns[0]?.error).toContain("2 回目の返事: not a json reply");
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
      { capYen: 72000 },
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
      costYen: 71999,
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

  it("switches to gpt-6-luna once a cap set through the cap use case is reached by usage the runner recorded", async () => {
    const world = buildWorld(["task-1"], { plan: () => passingPlan() });
    const usecaseDependencies = {
      repository: world.repository,
      now: world.dependencies.now,
      newId: () => `cap-id-${Math.random()}`,
    };
    world.repository.budgets.set(tenantId, {
      tenantId,
      monthlyCapYen: 72000,
      benefitProgram: "venueHalfMonthly",
      startMonth: "2027-01",
      endMonth: "2027-03",
    });
    world.repository.stepRuns.set("seed-run", {
      id: "seed-run",
      tenantId,
      taskStepId: "seed-step",
      startedAt: "2027-01-04T12:00:00.000Z",
      endedAt: null,
      result: null,
      output: null,
      error: null,
    });
    await finishTaskStepRun(usecaseDependencies, {
      tenantId,
      taskStepRunId: "seed-run",
      outcome: "failed",
      result: "",
      error: null,
      usages: [
        {
          model: "gpt-6-luna",
          inputTokens: 1,
          outputTokens: 1,
          costYen: 71999,
        },
      ],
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
        readBaselineSnapshot: async () => null,
        saveBaselineSnapshot: async () => undefined,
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

const operatorActor: Actor = {
  id: "operator-1",
  name: "運営",
  email: "operator@example.com",
  tenantId: null,
  tenantName: null,
  isSuperAdmin: true,
  isOwner: false,
  permissions: [],
};

function workStepStatusOf(
  repository: InMemoryTaskRunnerRepository,
): string | undefined {
  return [...repository.steps.values()].find(
    (step) => step.taskId === "task-1" && step.kind === "work",
  )?.status;
}

describe("runEmployeeLoop operator answer", () => {
  it("re-runs the held step with the operator's answer in the AI prompt, and keeps the step waiting until then", async () => {
    const answer = "apply the 10 percent discount to the renewal";
    const consultReply = JSON.stringify({
      sentences: [],
      readings: [],
      consultReason: "sourceMissing",
    });
    const answerReply = JSON.stringify({
      sentences: [{ text: "discount applied", sourceIds: ["source-1"] }],
      readings: [],
      consultReason: null,
    });
    const supportPipeline: TaskPipeline = {
      kind: "support",
      taskTypeId: "task-type-engineer",
      sources: [{ id: "source-1", text: "the renewal price list" }],
    };
    let workRequests = 0;
    const stepStatusBeforeRerun: (string | undefined)[] = [];
    const world = buildWorld(
      ["task-1"],
      {
        work: () => {
          workRequests += 1;
          if (workRequests === 1) {
            return consultReply;
          }
          stepStatusBeforeRerun.push(workStepStatusOf(world.repository));
          return answerReply;
        },
      },
      { pipeline: supportPipeline },
    );

    const held = await runEmployeeLoop(world.dependencies, {
      tenantId,
      employeeId,
    });
    expect(held).toEqual({ delivered: [], held: ["task-1"] });
    const consultation = world.repository.consultations[0];
    if (!consultation) {
      throw new Error("no operator consultation was raised");
    }

    const answerUseCase = new OperatorConsultationAnswerUseCase({
      repository: world.repository,
      tasks: world.repository,
      now: world.clock.now,
      newId: () => "operator-answer-1",
      tenantBenefits: world.repository,
      operatorNoticeMailer: {
        sendOperatorNotice: async () => undefined,
      },
      operatorEmail: null,
    });
    await answerUseCase.execute({
      actor: operatorActor,
      operatorConsultationId: consultation.id,
      body: answer,
      decision: "proceed",
      customerQuestion: null,
    });
    await runEmployeeLoop(world.dependencies, { tenantId, employeeId });

    const workPrompts = world.calls
      .filter((call) => call.purpose === "work")
      .map((call) => call.prompt);
    expect(workPrompts).toHaveLength(2);
    expect(workPrompts[1]).toContain(answer);
    expect(stepStatusBeforeRerun).toEqual(["waiting"]);
  });
});

describe("runEmployeeLoop delivered support text", () => {
  it("stores each delivered support sentence as a plain result line", async () => {
    const supportPipeline: TaskPipeline = {
      kind: "support",
      taskTypeId: "task-type-engineer",
      sources: [{ id: "source-1", text: "source text" }],
    };
    const world = buildWorld(
      ["task-1"],
      {
        work: () =>
          JSON.stringify({
            sentences: [
              { text: "first sentence", sourceIds: ["source-1"] },
              { text: "second sentence", sourceIds: ["source-1"] },
            ],
            readings: [],
            consultReason: null,
          }),
      },
      { pipeline: supportPipeline },
    );

    await runEmployeeLoop(world.dependencies, {
      tenantId,
      employeeId,
    });

    expect([...world.repository.results.values()][0]?.body).toBe(
      "first sentence\nsecond sentence",
    );
  });
});

class RecordingWorkspaceFactory implements TaskWorkspaceFactory {
  public readonly createdFor: string[] = [];
  public readonly openedFor: string[] = [];
  public readonly removedFor: string[] = [];
  public readonly openReturnsNull: boolean;
  public readonly savedBaselineSnapshot: string | null;
  public readonly currentSnapshot: string | null;
  public readonly commands: string[][] = [];
  private workspace: TaskWorkspace | null = null;

  public constructor(
    options: {
      openReturnsNull?: boolean;
      savedBaselineSnapshot?: string | null;
      currentSnapshot?: string | null;
    } = {},
  ) {
    this.openReturnsNull = options.openReturnsNull ?? false;
    this.savedBaselineSnapshot = options.savedBaselineSnapshot ?? "snapshot-0";
    this.currentSnapshot = options.currentSnapshot ?? null;
  }

  public async create(taskId: string): Promise<TaskWorkspace> {
    this.createdFor.push(taskId);
    this.workspace = this.buildWorkspace(taskId);
    return this.workspace;
  }

  public async open(taskId: string): Promise<TaskWorkspace | null> {
    this.openedFor.push(taskId);
    if (this.openReturnsNull) {
      return null;
    }
    this.workspace ??= this.buildWorkspace(taskId);
    return this.workspace;
  }

  private buildWorkspace(taskId: string): TaskWorkspace {
    let snapshots = 0;
    return {
      directory: "/work/recorded",
      run: async (argv: readonly string[]) => {
        this.commands.push([...argv]);
        if (sameCommand(argv, WORKSPACE_SNAPSHOT_COMMAND)) {
          snapshots += 1;
          return {
            exitCode: 0,
            output: this.currentSnapshot ?? `snapshot-${snapshots}`,
          };
        }
        return { exitCode: 0, output: "check output" };
      },
      remove: async () => {
        this.removedFor.push(taskId);
      },
      readBaselineSnapshot: async () => this.savedBaselineSnapshot,
      saveBaselineSnapshot: async () => undefined,
    };
  }
}

type RevisionWorld = ReturnType<typeof buildWorld> & {
  revisionRequests: TaskResultRevisionRequest[];
  resolvedRevisionRequests: Record<string, string>;
  crashPoint: string | null;
  revisionApplications: number;
};

async function deliveredRevisionWorld(): Promise<RevisionWorld> {
  const world = buildWorld(["task-1"], {});
  await runEmployeeLoop(world.dependencies, { tenantId, employeeId });
  const task = world.repository.tasks.get("task-1");
  if (!task) throw new Error("task-1 was not seeded");
  world.repository.tasks.set("task-1", { ...task, status: "waiting" });
  const previousResult = [...world.repository.results.values()][0];
  if (!previousResult) throw new Error("task-1 result was not seeded");
  world.repository.revisionRequests.push({
    id: "revision-v1",
    tenantId,
    taskResultId: previousResult.id,
    startLine: 2,
    endLine: 2,
    body: "Clarify line 2",
    requestedByUserId: "owner",
    resolvedTaskResultId: null,
    createdAt: "2027-01-05T00:01:00.000Z",
  });
  return Object.assign(world, {
    revisionRequests: world.repository.revisionRequests,
    resolvedRevisionRequests: {},
    crashPoint: null,
    revisionApplications: 0,
  });
}

async function revisionWorldWithInitialCheckOutput(
  checkOutput: object,
): Promise<RevisionWorld> {
  const world = await deliveredRevisionWorld();
  const initialCheckStep = [...world.repository.steps.values()].find(
    (step) => step.kind === "check",
  );
  const initialCheckRun = initialCheckStep
    ? [...world.repository.stepRuns.values()].find(
        (run) => run.taskStepId === initialCheckStep.id,
      )
    : undefined;
  if (!initialCheckRun) throw new Error("initial check run was not seeded");
  world.repository.stepRuns.set(initialCheckRun.id, {
    ...initialCheckRun,
    output: JSON.stringify(checkOutput),
  });
  const task = world.repository.tasks.get("task-1");
  if (!task) throw new Error("task-1 was not seeded");
  world.repository.tasks.set("task-1", {
    ...task,
    status: "working",
    startedAt: "2027-01-04T00:00:00.000Z",
  });
  await world.dependencies.gateway.planTaskRevisionSteps({
    tenantId,
    taskId: "task-1",
    estimatedMinutes: 30,
    steps: [
      { kind: "work", instruction: "continue the revision" },
      { kind: "check", instruction: "check the revision" },
      { kind: "deliver", instruction: "deliver the revision" },
    ],
  });
  return world;
}

async function runBoundedRevisionLoop(world: RevisionWorld) {
  const gateway = world.dependencies.gateway;
  let claims = 0;
  const boundedGateway = Object.assign(
    Object.create(Object.getPrototypeOf(gateway)),
    gateway,
    {
      claimNextTask: async (
        ...args: Parameters<typeof gateway.claimNextTask>
      ) => {
        claims += 1;
        if (claims > 4) throw new Error("revision loop exceeded claim bound");
        return gateway.claimNextTask(...args);
      },
    },
  );
  return runEmployeeLoop(
    { ...world.dependencies, gateway: boundedGateway },
    { tenantId, employeeId },
  );
}

class PersistentRevisionWorkspace implements TaskWorkspaceFactory {
  private readonly directories: string[] = [];
  private createCount = 0;
  public async create(): Promise<TaskWorkspace> {
    const directory = mkdtempSync(join(tmpdir(), "revision-workspace-"));
    this.directories.push(directory);
    this.createCount += 1;
    if (this.createCount === 1) {
      writeFileSync(join(directory, "round-one.txt"), "round one");
    }
    return this.workspace(directory);
  }
  public async open(): Promise<TaskWorkspace | null> {
    return null;
  }
  public async has(file: string): Promise<boolean> {
    const directory = this.directories.at(-1);
    if (!directory) return false;
    try {
      readFileSync(join(directory, file));
      return true;
    } catch {
      return false;
    }
  }
  public async write(file: string, value: string): Promise<void> {
    const directory = this.directories.at(-1);
    if (!directory) throw new Error("workspace was not created");
    writeFileSync(join(directory, file), value);
  }
  private workspace(directory: string): TaskWorkspace {
    return {
      directory,
      run: async (argv) => {
        try {
          const result = await execFileAsync(argv[0] ?? "", argv.slice(1), {
            cwd: directory,
          });
          return { exitCode: 0, output: result.stdout || result.stderr };
        } catch (error) {
          const failure = error as {
            code?: number;
            stdout?: string;
            stderr?: string;
          };
          return {
            exitCode: typeof failure.code === "number" ? failure.code : 1,
            output: failure.stdout || failure.stderr || "",
          };
        }
      },
      remove: async () => {
        rmSync(directory, { recursive: true, force: true });
      },
      readBaselineSnapshot: async () => null,
      saveBaselineSnapshot: async () => undefined,
    };
  }
}

describe("runEmployeeLoop engineer workspace", () => {
  it("revises a delivered task instead of claiming the completed steps forever", async () => {
    const world = buildWorld(["task-1"], {});
    const seedDependencies = {
      repository: world.repository,
      now: world.clock.now,
      newId: () => `revision-seed-${Math.random()}`,
    };
    const claimed = await claimNextTask(seedDependencies, {
      tenantId,
      employeeId,
    });
    expect(claimed?.task.id).toBe("task-1");
    const steps = await planTaskSteps(seedDependencies, {
      tenantId,
      taskId: "task-1",
      estimatedMinutes: 30,
      steps: [
        { kind: "work", instruction: "write the first version" },
        { kind: "check", instruction: "review the first version" },
        { kind: "deliver", instruction: "deliver the first version" },
      ],
    });
    for (const step of steps) {
      const run = await startTaskStepRun(seedDependencies, {
        tenantId,
        taskStepId: step.id,
      });
      await finishTaskStepRun(seedDependencies, {
        tenantId,
        taskStepRunId: run.id,
        outcome: "passed",
        result:
          step.kind === "check"
            ? JSON.stringify({ passed: true, reviews: [] })
            : "first version",
        error: null,
        usages: [],
      });
    }
    const task = world.repository.tasks.get("task-1");
    if (!task) throw new Error("task was not seeded");
    world.repository.tasks.set("task-1", { ...task, status: "waiting" });
    world.repository.results.set("result-v1", {
      id: "result-v1",
      tenantId,
      taskId: "task-1",
      version: 1,
      body: "first version",
      status: "delivered",
      createdAt: "2027-01-05T00:00:00.000Z",
    });
    world.repository.revisionRequests.push({
      id: "revision-v1",
      tenantId,
      taskResultId: "result-v1",
      startLine: 2,
      endLine: 2,
      body: "Clarify line 2",
      requestedByUserId: "owner",
      resolvedTaskResultId: null,
      createdAt: "2027-01-05T00:01:00.000Z",
    });
    let claimCount = 0;
    const gateway = world.dependencies.gateway;
    const boundedGateway = Object.assign(
      Object.create(Object.getPrototypeOf(gateway)),
      gateway,
      {
        claimNextTask: async (
          ...args: Parameters<typeof gateway.claimNextTask>
        ) => {
          claimCount += 1;
          if (claimCount > 3)
            throw new Error("revision loop exceeded claim bound");
          return gateway.claimNextTask(...args);
        },
      },
    );

    const outcome = await runEmployeeLoop(
      { ...world.dependencies, gateway: boundedGateway },
      { tenantId, employeeId },
    );

    expect(outcome).toEqual({ delivered: ["task-1"], held: [] });
    expect(
      [...world.repository.results.values()].map(({ version }) => version),
    ).toEqual([1, 2]);
  });

  it("passes the unresolved line range, request text, and previous result to revision work and reruns every review", async () => {
    const world = await deliveredRevisionWorld();
    const revisionCalls: string[] = [];
    world.dependencies.models["gpt-6-luna"] = new ScriptedEmployeeAiModel(
      async (request) => {
        if (request.purpose === "work") revisionCalls.push(request.prompt);
        return request.purpose === "review"
          ? JSON.stringify({ passed: true, findings: [] })
          : request.purpose === "plan"
            ? passingPlan()
            : "second version\nsecond line";
      },
      1,
    );
    await runBoundedRevisionLoop(world);
    expect(revisionCalls.some((prompt) => prompt.includes("line 2"))).toBe(
      true,
    );
    expect(
      revisionCalls.some((prompt) => prompt.includes("Clarify line 2")),
    ).toBe(true);
    expect(
      revisionCalls.some((prompt) => prompt.includes("changed the file")),
    ).toBe(true);
    expect(
      [...world.repository.results.values()].map(({ version }) => version),
    ).toEqual([1, 2]);
    expect(world.repository.steps.size).toBeGreaterThan(3);
    expect(
      world.calls.filter(({ purpose }) => purpose === "review").length,
    ).toBeGreaterThan(1);
  });

  it("requires revision work to preserve unrequested lines and revision reviews to verify every request", async () => {
    const world = await deliveredRevisionWorld();
    await runBoundedRevisionLoop(world);
    const workPrompt = world.calls
      .filter((call) => call.purpose === "work")
      .at(-1)?.prompt;
    const revisionReviewPrompts = world.calls
      .filter((call) => call.purpose === "review")
      .slice(1)
      .map((call) => call.prompt);
    expect(workPrompt).toContain("Clarify line 2");
    expect(workPrompt).toMatch(/every other line|その他の行|他の行/);
    expect(revisionReviewPrompts.length).toBeGreaterThan(0);
    expect(
      revisionReviewPrompts.every((prompt) => prompt.includes("first version")),
    ).toBe(true);
    expect(
      revisionReviewPrompts.every((prompt) =>
        prompt.includes("Clarify line 2"),
      ),
    ).toBe(true);
    expect(
      revisionReviewPrompts.every((prompt) =>
        /not applied|unrequested|適用されていない|未依頼/.test(prompt),
      ),
    ).toBe(true);
  });

  it("leaves a request made during revision for version three", async () => {
    const world = await deliveredRevisionWorld();
    let injected = false;
    world.dependencies.models["gpt-6-luna"] = new ScriptedEmployeeAiModel(
      async (request) => {
        if (request.purpose === "work" && !injected) {
          injected = true;
          world.revisionRequests.push({
            id: "revision-during-v2",
            tenantId,
            taskResultId: "result-v2",
            startLine: 1,
            endLine: 1,
            body: "Change the new heading",
            requestedByUserId: "owner",
            resolvedTaskResultId: null,
            createdAt: "2027-01-05T00:02:00.000Z",
          });
        }
        return request.purpose === "review"
          ? JSON.stringify({ passed: true, findings: [] })
          : request.purpose === "plan"
            ? passingPlan()
            : "revised output";
      },
      1,
    );
    await runBoundedRevisionLoop(world);
    expect(
      [...world.repository.results.values()].map(({ version }) => version),
    ).toEqual([1, 2, 3]);
    const resultV2 = [...world.repository.results.values()].find(
      (result) => result.version === 2,
    );
    const resultV3 = [...world.repository.results.values()].find(
      (result) => result.version === 3,
    );
    expect(
      Object.fromEntries(
        world.repository.revisionRequests.map((request) => [
          request.id,
          request.resolvedTaskResultId,
        ]),
      ),
    ).toEqual({
      "revision-v1": resultV2?.id,
      "revision-during-v2": resultV3?.id,
    });
  });

  it("uses the latest delivered version and original target text for a request made during revision", async () => {
    const world = await deliveredRevisionWorld();
    const firstResult = [...world.repository.results.values()][0];
    if (!firstResult) throw new Error("initial result missing");
    world.repository.results.set(firstResult.id, {
      ...firstResult,
      body: "keep this\nA target\nkeep this too",
    });
    world.revisionRequests[0] = {
      ...world.revisionRequests[0],
      startLine: 2,
      endLine: 2,
      body: "Apply A",
    };
    let injected = false;
    let workCalls = 0;
    const defaultModel = world.dependencies.models["gpt-6-luna"];
    world.dependencies.models["gpt-6-luna"] = {
      complete: async (request) => {
        if (request.purpose === "work") {
          workCalls += 1;
          if (!injected) {
            injected = true;
            world.revisionRequests.push({
              id: "revision-v1-b",
              tenantId,
              taskResultId: firstResult.id,
              startLine: 2,
              endLine: 2,
              body: "Apply B",
              requestedByUserId: "owner",
              resolvedTaskResultId: null,
              createdAt: "2027-01-05T00:02:00.000Z",
            });
          }
        }
        const response = await defaultModel.complete(request);
        return request.purpose === "work"
          ? {
              ...response,
              text:
                workCalls === 1
                  ? "keep this\nA changed\nkeep this too"
                  : "keep this\nA changed\nB changed",
            }
          : response;
      },
    };

    await runBoundedRevisionLoop(world);

    const roundThreeCalls = world.calls
      .filter((call) => call.purpose === "plan" || call.purpose === "work")
      .slice(-2);
    const resultV2 = [...world.repository.results.values()].find(
      (result) => result.version === 2,
    );
    expect(resultV2?.body).toBe("keep this\nA changed\nkeep this too");
    expect(roundThreeCalls).toHaveLength(2);
    for (const call of roundThreeCalls) {
      expect(call.prompt).toContain(resultV2?.body);
      expect(call.prompt).toContain('"targetText":"A target"');
    }
  });

  it("marks only the delivered revision round's deliver step done, leaving its run for the runner to finish", async () => {
    const world = await deliveredRevisionWorld();
    const task = world.repository.tasks.get("task-1");
    if (!task) throw new Error("task was not seeded");
    world.repository.tasks.set("task-1", { ...task, status: "working" });
    await world.dependencies.gateway.planTaskRevisionSteps({
      tenantId,
      taskId: "task-1",
      estimatedMinutes: 30,
      steps: [
        { kind: "work", instruction: "revise" },
        { kind: "check", instruction: "check" },
        { kind: "deliver", instruction: "deliver" },
      ],
    });
    await world.repository.saveResult({
      id: "result-v2",
      tenantId,
      taskId: "task-1",
      version: 2,
      round: 1,
      body: "revised",
      status: "passed",
      createdAt: "2027-01-05T00:02:00.000Z",
    });
    const deliverStep = [...world.repository.steps.values()].find(
      (step) => step.round === 1 && step.kind === "deliver",
    );
    if (!deliverStep) throw new Error("revision deliver step missing");
    const deliverRun = await startTaskStepRun(
      {
        repository: world.repository,
        now: world.clock.now,
        newId: () => "revision-deliver-run",
      },
      { tenantId, taskStepId: deliverStep.id },
    );

    await world.repository.deliverTaskResultAtomic({
      tenantId,
      taskId: "task-1",
      taskResultId: "result-v2",
      revisionRequestIds: ["revision-v1"],
    });

    expect(world.repository.steps.get(deliverStep.id)?.status).toBe("done");
    expect(world.repository.stepRuns.get(deliverRun.id)).toMatchObject({
      endedAt: null,
      result: null,
    });
  });

  it("holds a revision when the previous check saved no workspace archive", async () => {
    const world = await revisionWorldWithInitialCheckOutput({
      passed: true,
      reviews: [],
    });

    await expect(
      runEmployeeLoop(
        {
          ...world.dependencies,
          workspaces: new RecordingWorkspaceFactory({ openReturnsNull: true }),
        },
        { tenantId, employeeId },
      ),
    ).resolves.toEqual({ delivered: [], held: ["task-1"] });
    expect(world.repository.consultations[0]?.reason).toBe("sourceMissing");
  });

  it("fails the revision when the saved archive is larger than the restore limit", async () => {
    const world = await revisionWorldWithInitialCheckOutput({
      passed: true,
      reviews: [],
      workspaceArchive: "x".repeat(2_000_001),
    });

    await expect(
      runEmployeeLoop(
        {
          ...world.dependencies,
          workspaces: new RecordingWorkspaceFactory({ openReturnsNull: true }),
        },
        { tenantId, employeeId },
      ),
    ).rejects.toThrow("作業の場所の保存データが上限を超えています");
  });

  it("keeps a request made before a stopped revision round for the resumed round", async () => {
    const world = await deliveredRevisionWorld();
    let injected = false;
    world.dependencies.models["gpt-6-luna"] = new ScriptedEmployeeAiModel(
      async (request) => {
        if (request.purpose === "work" && !injected) {
          injected = true;
          world.revisionRequests.push({
            id: "revision-during-stop",
            tenantId,
            taskResultId: "result-v1",
            startLine: 1,
            endLine: 1,
            body: "Keep the heading concise",
            requestedByUserId: "owner",
            resolvedTaskResultId: null,
            round: null,
            createdAt: "2027-01-05T00:02:00.000Z",
          });
        }
        return request.purpose === "review"
          ? JSON.stringify({ passed: true, findings: [] })
          : request.purpose === "plan"
            ? passingPlan()
            : "revised output";
      },
      1,
    );
    const finishTaskStepRun = world.dependencies.gateway.finishTaskStepRun.bind(
      world.dependencies.gateway,
    );
    let stopped = false;
    world.dependencies.gateway.finishTaskStepRun = async (input) => {
      const result = await finishTaskStepRun(input);
      if (!stopped) {
        stopped = true;
        throw new Error("runner stopped after the work step");
      }
      return result;
    };

    await expect(runBoundedRevisionLoop(world)).rejects.toThrow(
      "runner stopped after the work step",
    );
    await runBoundedRevisionLoop(world);

    const latest = [...world.repository.results.values()].sort(
      (left, right) => right.version - left.version,
    )[0];
    expect(latest?.version).toBe(3);
    expect(
      world.calls.some(
        (call) =>
          call.purpose === "plan" &&
          call.prompt.includes("Keep the heading concise"),
      ),
    ).toBe(true);
    expect(
      world.revisionRequests.find(
        (request) => request.id === "revision-during-stop",
      )?.resolvedTaskResultId,
    ).toBe(latest?.id);
    expect(
      world.revisionRequests.find(
        (request) => request.id === "revision-during-stop",
      )?.round,
    ).toBe(2);
  });

  it.each(["during revision work", "after result recording", "after delivery"])(
    "resumes %s without applying a revision twice",
    async (crashPoint) => {
      const world = await deliveredRevisionWorld();
      world.crashPoint = crashPoint;
      world.dependencies.models["gpt-6-luna"] = new ScriptedEmployeeAiModel(
        async (request) => {
          if (request.purpose === "work") {
            world.revisionApplications += 1;
          }
          return request.purpose === "review"
            ? JSON.stringify({ passed: true, findings: [] })
            : request.purpose === "plan"
              ? passingPlan()
              : "revised output";
        },
        1,
      );
      world.dependencies.workspaces = new RecordingWorkspaceFactory();
      if (crashPoint === "during revision work") {
        const startTaskStepRun =
          world.dependencies.gateway.startTaskStepRun.bind(
            world.dependencies.gateway,
          );
        let crashed = false;
        world.dependencies.gateway.startTaskStepRun = async (input) => {
          if (!crashed) {
            crashed = true;
            throw new Error("gateway call failed once");
          }
          return startTaskStepRun(input);
        };
      }
      if (crashPoint === "after result recording") {
        const deliverTaskResult =
          world.dependencies.gateway.deliverTaskResult.bind(
            world.dependencies.gateway,
          );
        let deliveryFailed = false;
        world.dependencies.gateway.deliverTaskResult = async (input) => {
          if (!deliveryFailed) {
            deliveryFailed = true;
            throw new Error("gateway call failed once");
          }
          return deliverTaskResult(input);
        };
        const finishTaskStepRun =
          world.dependencies.gateway.finishTaskStepRun.bind(
            world.dependencies.gateway,
          );
        let stopped = false;
        world.dependencies.gateway.finishTaskStepRun = async (input) => {
          const run = world.repository.stepRuns.get(input.taskStepRunId);
          const step = run && world.repository.steps.get(run.taskStepId);
          const result = await finishTaskStepRun(input);
          if (!stopped && step?.kind === "deliver") {
            stopped = true;
            throw new Error("runner stopped after result recording");
          }
          return result;
        };
      }
      if (crashPoint === "after delivery") {
        const finishTaskStepRun =
          world.dependencies.gateway.finishTaskStepRun.bind(
            world.dependencies.gateway,
          );
        let crashed = false;
        world.dependencies.gateway.finishTaskStepRun = async (input) => {
          const run = world.repository.stepRuns.get(input.taskStepRunId);
          const step = run && world.repository.steps.get(run.taskStepId);
          const result = await finishTaskStepRun(input);
          if (!crashed && step?.kind === "deliver") {
            crashed = true;
            throw new Error("gateway call failed once");
          }
          return result;
        };
      }
      await expect(runBoundedRevisionLoop(world)).rejects.toThrow();
      const resumed = await runBoundedRevisionLoop(world);
      if (crashPoint === "after delivery") {
        expect(resumed).toEqual({ delivered: [], held: [] });
      } else {
        expect(resumed).toMatchObject({ delivered: ["task-1"] });
      }
      expect(
        [...world.repository.results.values()].map(({ version }) => version),
      ).toEqual([1, 2]);
      expect(world.revisionApplications).toBe(1);
      expect(world.repository.revisionRequests).toHaveLength(1);
      expect(world.repository.revisionRequests[0]?.resolvedTaskResultId).toBe(
        [...world.repository.results.values()].find(
          (result) => result.version === 2,
        )?.id,
      );
      expect(world.repository.tasks.get("task-1")?.status).toBe("delivered");
    },
  );

  it("restores files from the delivered version before revision work in a new workspace", async () => {
    const world = await deliveredRevisionWorld();
    const workspace = new PersistentRevisionWorkspace();
    world.dependencies.workspaces = workspace;
    world.dependencies.pipelines = [
      { ...engineerPipeline, checkCommand: ["sh", "-c", "true"] },
    ];
    let sawPreviousFile = false;
    world.dependencies.models["gpt-6-luna"] = new ScriptedEmployeeAiModel(
      async (request) => {
        if (request.purpose === "work") {
          sawPreviousFile ||= await workspace.has("round-one.txt");
          await workspace.write("round-two.txt", "created in round two");
        }
        return request.purpose === "review"
          ? JSON.stringify({ passed: true, findings: [] })
          : request.purpose === "plan"
            ? passingPlan()
            : "revised output";
      },
      1,
    );
    await runBoundedRevisionLoop(world);
    expect(sawPreviousFile).toBe(true);
  });

  it("restores the delivered workspace after removal before normal revision work", async () => {
    const world = buildWorld(
      ["task-1"],
      {},
      { pipeline: { ...engineerPipeline, checkCommand: ["sh", "-c", "true"] } },
    );
    const workspace = new PersistentRevisionWorkspace();
    world.dependencies.workspaces = workspace;
    let workCalls = 0;
    let sawPreviousFile = false;
    world.dependencies.models["gpt-6-luna"] = new ScriptedEmployeeAiModel(
      async (request) => {
        if (request.purpose === "review") {
          return JSON.stringify({ passed: true, findings: [] });
        }
        if (request.purpose === "plan") return passingPlan();
        workCalls += 1;
        if (workCalls === 1) {
          await workspace.write("round-one.txt", "round one changed");
        }
        if (workCalls === 2) {
          sawPreviousFile = await workspace.has("round-one.txt");
          await workspace.write("round-two.txt", "created in round two");
        }
        return "revised output";
      },
      1,
    );

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-1"], held: [] });
    const task = world.repository.tasks.get("task-1");
    const previousResult = [...world.repository.results.values()][0];
    if (!task || !previousResult) throw new Error("initial delivery missing");
    world.repository.tasks.set("task-1", { ...task, status: "waiting" });
    world.repository.revisionRequests.push({
      id: "revision-after-removal",
      tenantId,
      taskResultId: previousResult.id,
      startLine: 1,
      endLine: 1,
      body: "Revise the first line",
      requestedByUserId: "owner",
      resolvedTaskResultId: null,
      round: null,
      createdAt: "2027-01-05T00:01:00.000Z",
    });

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-1"], held: [] });
    expect(workCalls).toBe(2);
    expect(sawPreviousFile).toBe(true);
  });

  it("recovers a revision round from persisted steps when the delivered version is not one", async () => {
    const world = await deliveredRevisionWorld();
    const delivered = [...world.repository.results.values()][0];
    if (!delivered) throw new Error("initial result missing");
    world.repository.results.set(delivered.id, { ...delivered, version: 2 });
    world.repository.results.set("draft-v1", {
      id: "draft-v1",
      tenantId,
      taskId: "task-1",
      version: 1,
      body: "old draft",
      status: "draft",
      createdAt: "2027-01-05T00:00:30.000Z",
    });

    let revisionPlanCalls = 0;
    const planTaskRevisionSteps =
      world.dependencies.gateway.planTaskRevisionSteps.bind(
        world.dependencies.gateway,
      );
    world.dependencies.gateway.planTaskRevisionSteps = async (input) => {
      revisionPlanCalls += 1;
      return planTaskRevisionSteps(input);
    };
    const finishTaskStepRun = world.dependencies.gateway.finishTaskStepRun.bind(
      world.dependencies.gateway,
    );
    let stopped = false;
    world.dependencies.gateway.finishTaskStepRun = async (input) => {
      const finished = await finishTaskStepRun(input);
      const stepRun = world.repository.stepRuns.get(input.taskStepRunId);
      const step = stepRun && world.repository.steps.get(stepRun.taskStepId);
      if (!stopped && step?.kind === "work") {
        stopped = true;
        throw new Error("runner stopped after the revision work step");
      }
      return finished;
    };

    await expect(runBoundedRevisionLoop(world)).rejects.toThrow(
      "runner stopped after the revision work step",
    );
    await expect(runBoundedRevisionLoop(world)).resolves.toEqual({
      delivered: ["task-1"],
      held: [],
    });

    expect(revisionPlanCalls).toBe(1);
    expect(
      [...world.repository.results.values()]
        .filter((result) => result.status === "delivered")
        .map((result) => result.version)
        .sort((left, right) => left - right),
    ).toEqual([2, 3]);
    expect(world.repository.results.get("draft-v1")?.status).toBe("draft");
  });

  it("restores the previous archive when the workspace is lost after revision work started", async () => {
    const world = await deliveredRevisionWorld();
    const initialCheckStep = [...world.repository.steps.values()].find(
      (step) => step.kind === "check",
    );
    const initialCheckRun = initialCheckStep
      ? [...world.repository.stepRuns.values()].find(
          (run) => run.taskStepId === initialCheckStep.id,
        )
      : undefined;
    if (!initialCheckRun) throw new Error("initial check run was not seeded");
    world.repository.stepRuns.set(initialCheckRun.id, {
      ...initialCheckRun,
      output: JSON.stringify({
        passed: true,
        reviews: [],
        workspaceSnapshot: "previous-snapshot",
        workspaceArchive: "archive-data",
      }),
    });
    const task = world.repository.tasks.get("task-1");
    if (!task) throw new Error("task-1 was not seeded");
    world.repository.tasks.set("task-1", {
      ...task,
      status: "working",
      startedAt: "2027-01-04T00:00:00.000Z",
    });
    await world.dependencies.gateway.planTaskRevisionSteps({
      tenantId,
      taskId: "task-1",
      estimatedMinutes: 30,
      steps: [
        { kind: "work", instruction: "continue the revision" },
        { kind: "check", instruction: "check the revision" },
        { kind: "deliver", instruction: "deliver the revision" },
      ],
    });
    const workspaces = new RecordingWorkspaceFactory({
      openReturnsNull: true,
      savedBaselineSnapshot: "previous-snapshot",
    });

    await runEmployeeLoop(
      { ...world.dependencies, workspaces },
      { tenantId, employeeId },
    );

    expect(
      workspaces.commands.some((argv) => argv.join(" ").includes("base64 -d")),
    ).toBe(true);
  });

  it("removes a partial workspace when restoring a lost revision workspace fails", async () => {
    const world = await deliveredRevisionWorld();
    const initialCheckStep = [...world.repository.steps.values()].find(
      (step) => step.kind === "check",
    );
    const initialCheckRun = initialCheckStep
      ? [...world.repository.stepRuns.values()].find(
          (run) => run.taskStepId === initialCheckStep.id,
        )
      : undefined;
    if (!initialCheckRun) throw new Error("initial check run was not seeded");
    world.repository.stepRuns.set(initialCheckRun.id, {
      ...initialCheckRun,
      output: JSON.stringify({
        passed: true,
        reviews: [],
        workspaceSnapshot: "previous-snapshot",
        workspaceArchive: "archive-data",
      }),
    });
    const task = world.repository.tasks.get("task-1");
    if (!task) throw new Error("task-1 was not seeded");
    world.repository.tasks.set("task-1", {
      ...task,
      status: "working",
      startedAt: "2027-01-04T00:00:00.000Z",
    });
    await world.dependencies.gateway.planTaskRevisionSteps({
      tenantId,
      taskId: "task-1",
      estimatedMinutes: 30,
      steps: [
        { kind: "work", instruction: "continue the revision" },
        { kind: "check", instruction: "check the revision" },
        { kind: "deliver", instruction: "deliver the revision" },
      ],
    });
    const workspaces = new RecordingWorkspaceFactory({
      openReturnsNull: true,
      savedBaselineSnapshot: "previous-snapshot",
    });
    const originalCreate = workspaces.create.bind(workspaces);
    workspaces.create = async (taskId) => {
      const workspace = await originalCreate(taskId);
      const originalRun = workspace.run;
      workspace.run = async (argv) => {
        if (argv.join(" ").includes("base64 -d")) {
          await originalRun(argv);
          return { exitCode: 1, output: "restore failed" };
        }
        return originalRun(argv);
      };
      return workspace;
    };

    await expect(
      runEmployeeLoop(
        { ...world.dependencies, workspaces },
        { tenantId, employeeId },
      ),
    ).rejects.toThrow("作業の場所を復元できません: restore failed");
    expect(workspaces.removedFor).toEqual(["task-1"]);
  });

  it("reruns current-round work after workspace loss without rerunning round-zero work", async () => {
    const world = await deliveredRevisionWorld();
    const task = world.repository.tasks.get("task-1");
    if (!task) throw new Error("task was not seeded");
    world.repository.tasks.set("task-1", { ...task, status: "working" });
    const initialWorkCalls = world.calls.filter(
      (call) => call.purpose === "work",
    ).length;
    await world.dependencies.gateway.planTaskRevisionSteps({
      tenantId,
      taskId: "task-1",
      estimatedMinutes: 30,
      steps: [
        { kind: "work", instruction: "continue the revision" },
        { kind: "check", instruction: "check the revision" },
        { kind: "deliver", instruction: "deliver the revision" },
      ],
    });
    const revisionWorkStep = [...world.repository.steps.values()].find(
      (step) => step.kind === "work" && step.round > 0,
    );
    if (!revisionWorkStep)
      throw new Error("revision work step was not planned");
    const runnerDependencies = {
      repository: world.repository,
      now: world.clock.now,
      newId: () => `revision-run-${Math.random()}`,
    };
    const revisionWorkRun = await startTaskStepRun(runnerDependencies, {
      tenantId,
      taskStepId: revisionWorkStep.id,
    });
    await finishTaskStepRun(runnerDependencies, {
      tenantId,
      taskStepRunId: revisionWorkRun.id,
      outcome: "passed",
      result: "revision work completed",
      error: null,
      usages: [],
    });

    world.dependencies.workspaces = new RecordingWorkspaceFactory({
      openReturnsNull: true,
      savedBaselineSnapshot: "snapshot-0",
    });
    await runBoundedRevisionLoop(world);

    expect(world.calls.filter((call) => call.purpose === "work").length).toBe(
      initialWorkCalls + 1,
    );
  });

  it("resolves a request made during a revision after a stop before recording delivery completion", async () => {
    const world = await deliveredRevisionWorld();
    let injected = false;
    world.dependencies.models["gpt-6-luna"] = new ScriptedEmployeeAiModel(
      async (request) => {
        if (request.purpose === "work" && !injected) {
          injected = true;
          world.revisionRequests.push({
            id: "revision-after-deliver-stop",
            tenantId,
            taskResultId: "result-v2",
            startLine: 1,
            endLine: 1,
            body: "Change the new heading",
            requestedByUserId: "owner",
            resolvedTaskResultId: null,
            round: null,
            createdAt: "2027-01-05T00:02:00.000Z",
          });
        }
        return request.purpose === "review"
          ? JSON.stringify({ passed: true, findings: [] })
          : request.purpose === "plan"
            ? passingPlan()
            : "revised output";
      },
      1,
    );
    const finishTaskStepRun = world.dependencies.gateway.finishTaskStepRun.bind(
      world.dependencies.gateway,
    );
    let stopped = false;
    world.dependencies.gateway.finishTaskStepRun = async (input) => {
      const run = world.repository.stepRuns.get(input.taskStepRunId);
      const step = run && world.repository.steps.get(run.taskStepId);
      if (!stopped && step?.kind === "deliver") {
        stopped = true;
        throw new Error("runner stopped before delivery completion");
      }
      return finishTaskStepRun(input);
    };

    await expect(runBoundedRevisionLoop(world)).rejects.toThrow(
      "runner stopped before delivery completion",
    );
    await expect(runBoundedRevisionLoop(world)).resolves.toEqual({
      delivered: ["task-1"],
      held: [],
    });

    expect(
      [...world.repository.results.values()].map(({ version }) => version),
    ).toEqual([1, 2, 3]);
    const latest = [...world.repository.results.values()].find(
      (result) => result.version === 3,
    );
    expect(
      world.revisionRequests.find(
        (request) => request.id === "revision-after-deliver-stop",
      )?.resolvedTaskResultId,
    ).toBe(latest?.id);
  });

  it("holds a task after two malformed revision plans and still processes another waiting task", async () => {
    const world = buildWorld(["task-1"], {});
    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-1"], held: [] });

    const task = world.repository.tasks.get("task-1");
    const previousResult = [...world.repository.results.values()].find(
      (result) => result.taskId === "task-1",
    );
    if (!task || !previousResult) throw new Error("initial delivery missing");
    world.repository.tasks.set("task-1", { ...task, status: "waiting" });
    seedTaskRunnerWorld(world.repository, {
      tenantId,
      employeeId,
      taskIds: ["task-2"],
    });
    world.repository.revisionRequests.push({
      id: "revision-malformed-plan",
      tenantId,
      taskResultId: previousResult.id,
      startLine: 1,
      endLine: 1,
      body: "Revise the first line",
      requestedByUserId: "owner",
      resolvedTaskResultId: null,
      round: null,
      createdAt: "2027-01-05T00:01:00.000Z",
    });
    const defaultModel = world.dependencies.models["gpt-6-luna"];
    let planCalls = 0;
    let malformedRevisionPlanCalls = 0;
    world.dependencies.models["gpt-6-luna"] = {
      complete: async (request) => {
        if (request.purpose === "plan") planCalls += 1;
        if (
          request.purpose === "plan" &&
          request.prompt.includes("Revise the first line") &&
          (planCalls === 1 || planCalls === 2)
        ) {
          malformedRevisionPlanCalls += 1;
          return { text: "not a json reply" };
        }
        return defaultModel.complete(request);
      },
    };

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-2"], held: ["task-1"] });
    expect(world.repository.consultations.map((item) => item.reason)).toEqual([
      "repeatedStepFailure",
    ]);
    expect(world.repository.tasks.get("task-1")?.status).toBe("held");
    expect(malformedRevisionPlanCalls).toBe(2);
  });

  it("does not measure a resumed revision against the task's original start time", async () => {
    const world = await deliveredRevisionWorld();
    const task = world.repository.tasks.get("task-1");
    if (!task) throw new Error("task-1 was not seeded");
    world.repository.tasks.set("task-1", {
      ...task,
      status: "working",
      startedAt: "2027-01-04T00:00:00.000Z",
    });
    await world.dependencies.gateway.planTaskRevisionSteps({
      tenantId,
      taskId: "task-1",
      estimatedMinutes: 30,
      steps: [
        { kind: "work", instruction: "continue the revision" },
        { kind: "check", instruction: "check the revision" },
        { kind: "deliver", instruction: "deliver the revision" },
      ],
    });

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-1"], held: [] });
    expect(world.repository.consultations).toHaveLength(0);
  });

  it("starts a revision estimate and failure budget at the revision round", async () => {
    const world = await deliveredRevisionWorld();
    const firstStartedAt = world.repository.tasks.get("task-1")?.startedAt;
    world.clock.advanceMinutes(24 * 60);
    world.dependencies.models["gpt-6-luna"] = new ScriptedEmployeeAiModel(
      async (request) =>
        request.purpose === "plan"
          ? JSON.stringify({
              ambiguous: false,
              decisionNeeded: null,
              estimatedMinutes: 7,
              steps: [{ kind: "work", instruction: "revise" }],
            })
          : request.purpose === "review"
            ? JSON.stringify({ passed: true, findings: [] })
            : "revised output",
      1,
    );
    await runBoundedRevisionLoop(world);
    expect(world.repository.tasks.get("task-1")).toMatchObject({
      estimatedMinutes: 7,
      estimatedFinishAt: "2027-01-06T00:07:00.000Z",
      startedAt: firstStartedAt,
    });
    expect(world.repository.consultations).toHaveLength(0);
  });

  it("holds a revision canceled during its planning without starting revision steps", async () => {
    const world = await deliveredRevisionWorld();
    const callsBeforeRevision = world.calls.length;
    const defaultModel = world.dependencies.models["gpt-6-luna"];
    world.dependencies.models["gpt-6-luna"] = {
      complete: async (request) => {
        if (
          request.purpose === "plan" &&
          request.prompt.includes("Clarify line 2")
        ) {
          const task = world.repository.tasks.get("task-1");
          if (task)
            world.repository.tasks.set("task-1", {
              ...task,
              status: "canceled",
            });
          return { text: passingPlan() };
        }
        return defaultModel.complete(request);
      },
    };

    await expect(runBoundedRevisionLoop(world)).resolves.toEqual({
      delivered: [],
      held: ["task-1"],
    });
    expect(
      world.calls
        .slice(callsBeforeRevision)
        .some((call) => call.purpose === "work"),
    ).toBe(false);
    expect(
      [...world.repository.steps.values()].some(
        (step) => (step.round ?? 0) > 0,
      ),
    ).toBe(false);
    expect(world.repository.tasks.get("task-1")?.status).toBe("canceled");
  });

  it("does not archive the workspace at a passed check while the revision feature is off", async () => {
    const commands: string[] = [];
    let snapshots = 0;
    const world = buildWorld(
      ["task-1"],
      {},
      {
        workspace: {
          directory: "/work/no-archive",
          run: async (argv) => {
            commands.push(argv.join(" "));
            return sameCommand(argv, WORKSPACE_SNAPSHOT_COMMAND)
              ? { exitCode: 0, output: `snapshot-${++snapshots}` }
              : { exitCode: 0, output: "check output" };
          },
          remove: async () => undefined,
          readBaselineSnapshot: async () => null,
          saveBaselineSnapshot: async () => undefined,
        },
      },
    );
    world.dependencies.archiveWorkspaces = false;

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-1"], held: [] });
    expect(commands.some((command) => command.includes("tar"))).toBe(false);
  });

  it("stores the check output with only its verdict and reviews while workspace archiving is off", async () => {
    const world = buildWorld(["task-1"], {});
    world.dependencies.archiveWorkspaces = false;

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-1"], held: [] });

    const checkRuns = [...world.repository.stepRuns.values()].filter(
      (run) => world.repository.steps.get(run.taskStepId)?.kind === "check",
    );
    expect(checkRuns).toHaveLength(1);
    expect(
      Object.keys(JSON.parse(checkRuns[0]?.output ?? "null") as object),
    ).toEqual(["passed", "reviews"]);
  });

  it("creates the workspace once for a first-time engineer task", async () => {
    const world = buildWorld(["task-1"], {});
    const workspaces = new RecordingWorkspaceFactory();

    const outcome = await runEmployeeLoop(
      { ...world.dependencies, workspaces },
      { tenantId, employeeId },
    );

    expect(outcome.delivered).toEqual(["task-1"]);
    expect(workspaces.createdFor).toEqual(["task-1"]);
  });

  it("reuses the task's workspace when a stopped engineer task is resumed, and does not create one", async () => {
    const world = buildWorld(["task-1"], {});
    let sequence = 0;
    const deps = {
      repository: world.repository,
      now: world.clock.now,
      newId: () => {
        sequence += 1;
        return `resume-${sequence}`;
      },
    };
    await claimNextTask(deps, { tenantId, employeeId });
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
    const workspaces = new RecordingWorkspaceFactory();

    const outcome = await runEmployeeLoop(
      { ...world.dependencies, workspaces },
      { tenantId, employeeId },
    );

    expect(outcome.delivered).toEqual(["task-1"]);
    expect(workspaces.createdFor).toEqual([]);
  });

  it("restarts every completed work step when the workspace is lost before checks pass", async () => {
    const world = buildWorld(["task-1"], {});
    const claimed = await claimNextTask(
      {
        repository: world.repository,
        now: world.clock.now,
        newId: () => `seed-${world.repository.stepRuns.size}`,
      },
      { tenantId, employeeId },
    );
    expect(claimed?.task.id).toBe("task-1");
    const steps = await planTaskSteps(
      {
        repository: world.repository,
        now: world.clock.now,
        newId: () => `seed-${Math.random()}`,
      },
      {
        tenantId,
        taskId: "task-1",
        estimatedMinutes: 30,
        steps: [
          { kind: "work", instruction: "fix" },
          { kind: "check", instruction: "check" },
          { kind: "deliver", instruction: "deliver" },
        ],
      },
    );
    const workStep = steps[0];
    if (!workStep) {
      throw new Error("work step was not planned");
    }
    const workRun = await startTaskStepRun(
      {
        repository: world.repository,
        now: world.clock.now,
        newId: () => `seed-run-${Math.random()}`,
      },
      { tenantId, taskStepId: workStep.id },
    );
    await finishTaskStepRun(
      {
        repository: world.repository,
        now: world.clock.now,
        newId: () => `seed-run-${Math.random()}`,
      },
      {
        tenantId,
        taskStepRunId: workRun.id,
        outcome: "passed",
        result: "completed work",
        error: null,
        usages: [],
      },
    );
    const workspaces = new RecordingWorkspaceFactory({
      openReturnsNull: true,
    });

    const outcome = await runEmployeeLoop(
      { ...world.dependencies, workspaces },
      { tenantId, employeeId },
    );

    expect(outcome).toEqual({ delivered: ["task-1"], held: [] });
    expect(world.calls.map((call) => call.purpose)).toEqual(["work", "review"]);
    expect(world.calls.filter((call) => call.purpose === "work")).toHaveLength(
      1,
    );
  });

  it("delivers from the stored check result when the workspace is lost after checks pass", async () => {
    const world = buildWorld(["task-1"], {});
    const claimed = await claimNextTask(
      {
        repository: world.repository,
        now: world.clock.now,
        newId: () => `seed-${world.repository.stepRuns.size}`,
      },
      { tenantId, employeeId },
    );
    expect(claimed?.task.id).toBe("task-1");
    const steps = await planTaskSteps(
      {
        repository: world.repository,
        now: world.clock.now,
        newId: () => `seed-${Math.random()}`,
      },
      {
        tenantId,
        taskId: "task-1",
        estimatedMinutes: 30,
        steps: [
          { kind: "work", instruction: "fix" },
          { kind: "check", instruction: "check" },
          { kind: "deliver", instruction: "deliver" },
        ],
      },
    );
    const workStep = steps[0];
    const checkStep = steps[1];
    if (!workStep || !checkStep) {
      throw new Error("steps were not planned");
    }
    const runnerDependencies = {
      repository: world.repository,
      now: world.clock.now,
      newId: () => `seed-run-${Math.random()}`,
    };
    const workRun = await startTaskStepRun(runnerDependencies, {
      tenantId,
      taskStepId: workStep.id,
    });
    await finishTaskStepRun(runnerDependencies, {
      tenantId,
      taskStepRunId: workRun.id,
      outcome: "passed",
      result: "completed work",
      error: null,
      usages: [],
    });
    const checkRun = await startTaskStepRun(runnerDependencies, {
      tenantId,
      taskStepId: checkStep.id,
    });
    await finishTaskStepRun(runnerDependencies, {
      tenantId,
      taskStepRunId: checkRun.id,
      outcome: "passed",
      result: JSON.stringify({
        passed: true,
        reviews: [
          { reviewer: "change-check", passed: true, findings: [] },
          { reviewer: "check-command", passed: true, findings: [] },
          { reviewer: "ai-review", passed: true, findings: [] },
        ],
      }),
      error: null,
      usages: [],
    });
    const workspaces = new RecordingWorkspaceFactory({
      openReturnsNull: true,
    });

    const outcome = await runEmployeeLoop(
      { ...world.dependencies, workspaces },
      { tenantId, employeeId },
    );

    expect(outcome).toEqual({ delivered: ["task-1"], held: [] });
    expect(workspaces.createdFor).toEqual(["task-1"]);
    expect(
      world.calls.filter(
        (call) => call.purpose === "work" || call.purpose === "review",
      ),
    ).toEqual([]);
  });

  it("uses the saved baseline when an intact workspace resumes after work is done", async () => {
    const world = buildWorld(["task-1"], {});
    const claimed = await claimNextTask(
      {
        repository: world.repository,
        now: world.clock.now,
        newId: () => `seed-${world.repository.stepRuns.size}`,
      },
      { tenantId, employeeId },
    );
    expect(claimed?.task.id).toBe("task-1");
    const steps = await planTaskSteps(
      {
        repository: world.repository,
        now: world.clock.now,
        newId: () => `seed-${Math.random()}`,
      },
      {
        tenantId,
        taskId: "task-1",
        estimatedMinutes: 30,
        steps: [
          { kind: "work", instruction: "fix" },
          { kind: "check", instruction: "check" },
          { kind: "deliver", instruction: "deliver" },
        ],
      },
    );
    const workStep = steps[0];
    const checkStep = steps[1];
    if (!workStep || !checkStep) {
      throw new Error("work step was not planned");
    }
    const runnerDependencies = {
      repository: world.repository,
      now: world.clock.now,
      newId: () => `seed-run-${Math.random()}`,
    };
    const workRun = await startTaskStepRun(runnerDependencies, {
      tenantId,
      taskStepId: workStep.id,
    });
    await finishTaskStepRun(runnerDependencies, {
      tenantId,
      taskStepRunId: workRun.id,
      outcome: "passed",
      result: "completed work",
      error: null,
      usages: [],
    });
    const workspaces = new RecordingWorkspaceFactory({
      currentSnapshot: "snapshot-1",
      savedBaselineSnapshot: "snapshot-0",
    });

    const outcome = await runEmployeeLoop(
      { ...world.dependencies, workspaces },
      { tenantId, employeeId },
    );

    expect(outcome).toEqual({ delivered: ["task-1"], held: [] });
    expect(world.calls.map((call) => call.purpose)).toEqual(["review"]);
    const checkRuns = await world.repository.listStepRuns(
      tenantId,
      checkStep.id,
    );
    expect(checkRuns).toHaveLength(1);
    expect(JSON.parse(checkRuns[0]?.output ?? "{}")).toMatchObject({
      passed: true,
    });
  });

  it("reruns work when a resumed workspace has no changes since its saved baseline", async () => {
    const world = buildWorld(["task-1"], {});
    const claimed = await claimNextTask(
      {
        repository: world.repository,
        now: world.clock.now,
        newId: () => `seed-${world.repository.stepRuns.size}`,
      },
      { tenantId, employeeId },
    );
    expect(claimed?.task.id).toBe("task-1");
    const steps = await planTaskSteps(
      {
        repository: world.repository,
        now: world.clock.now,
        newId: () => `seed-${Math.random()}`,
      },
      {
        tenantId,
        taskId: "task-1",
        estimatedMinutes: 30,
        steps: [
          { kind: "work", instruction: "fix" },
          { kind: "check", instruction: "check" },
          { kind: "deliver", instruction: "deliver" },
        ],
      },
    );
    const workStep = steps[0];
    const checkStep = steps[1];
    if (!workStep || !checkStep) {
      throw new Error("work step was not planned");
    }
    const runnerDependencies = {
      repository: world.repository,
      now: world.clock.now,
      newId: () => `seed-run-${Math.random()}`,
    };
    const workRun = await startTaskStepRun(runnerDependencies, {
      tenantId,
      taskStepId: workStep.id,
    });
    await finishTaskStepRun(runnerDependencies, {
      tenantId,
      taskStepRunId: workRun.id,
      outcome: "passed",
      result: "completed work",
      error: null,
      usages: [],
    });
    const workspaces = new RecordingWorkspaceFactory({
      savedBaselineSnapshot: "snapshot-1",
    });

    const outcome = await runEmployeeLoop(
      { ...world.dependencies, workspaces },
      { tenantId, employeeId },
    );

    expect(outcome).toEqual({ delivered: ["task-1"], held: [] });
    expect(world.calls.map((call) => call.purpose)).toEqual([
      "review",
      "work",
      "review",
    ]);
    const checkRuns = await world.repository.listStepRuns(
      tenantId,
      checkStep.id,
    );
    expect(checkRuns.map((run) => run.result)).toEqual(["failed", "passed"]);
  });

  it("keeps the workspace of a task held for an operator consultation and removes only the delivered task's workspace", async () => {
    const world = buildWorld(["task-1", "task-2"], {
      work: (request) => {
        if (request.prompt.includes("task-1")) {
          throw new Error("upstream 500");
        }
        return "changed the file";
      },
    });
    const workspaces = new RecordingWorkspaceFactory();

    const outcome = await runEmployeeLoop(
      { ...world.dependencies, workspaces },
      { tenantId, employeeId },
    );

    expect(outcome).toEqual({ delivered: ["task-2"], held: ["task-1"] });
    expect(workspaces.removedFor).toEqual(["task-2"]);
  });

  it("removes the workspace of a task that completes", async () => {
    const world = buildWorld(["task-1"], {});
    const workspaces = new RecordingWorkspaceFactory();

    const outcome = await runEmployeeLoop(
      { ...world.dependencies, workspaces },
      { tenantId, employeeId },
    );

    expect(outcome.delivered).toEqual(["task-1"]);
    expect(workspaces.removedFor).toEqual(["task-1"]);
  });

  it("removes the workspace of a task whose run fails for good and stops the loop with that error", async () => {
    const world = buildWorld(["task-1"], {});
    const removedFor: string[] = [];
    const failingWorkspace = (taskId: string): TaskWorkspace => ({
      directory: "/work/failing",
      run: async () => {
        throw new Error("docker daemon unreachable");
      },
      remove: async () => {
        removedFor.push(taskId);
      },
      readBaselineSnapshot: async () => null,
      saveBaselineSnapshot: async () => undefined,
    });
    const workspaces: TaskWorkspaceFactory = {
      create: async (taskId) => failingWorkspace(taskId),
      open: async (taskId) => failingWorkspace(taskId),
    };

    await expect(
      runEmployeeLoop(
        { ...world.dependencies, workspaces },
        { tenantId, employeeId },
      ),
    ).rejects.toThrow("docker daemon unreachable");
    expect(removedFor).toEqual(["task-1"]);
  });
});

describe("runEmployeeLoop monthly cap applies only to tenants with a budget row", () => {
  it("keeps the model of a tenant without a budget row and switches a tenant whose budget row caps at 72000 yen", async () => {
    const cases: {
      title: string;
      capYen?: number;
      usedYen: number;
      expectedModel: EmployeeAiModelName;
    }[] = [
      {
        title: "no budget row keeps the default model at 72000 yen",
        usedYen: 72000,
        expectedModel: "claude-sonnet-5.6",
      },
      {
        title:
          "budget row capped at 72000 keeps the default model at 71999 yen",
        capYen: 72000,
        usedYen: 71999,
        expectedModel: "claude-sonnet-5.6",
      },
      {
        title: "budget row capped at 72000 switches to gpt-6-luna at 72000 yen",
        capYen: 72000,
        usedYen: 72000,
        expectedModel: "gpt-6-luna",
      },
    ];
    const actual: {
      title: string;
      modelName: EmployeeAiModelName | undefined;
    }[] = [];
    for (const row of cases) {
      const world = buildWorld(
        ["task-1"],
        { plan: () => passingPlan() },
        { capYen: row.capYen },
      );
      expect(world.repository.budgets.get(tenantId)?.monthlyCapYen).toBe(
        row.capYen,
      );
      world.repository.stepRuns.set("seed-run", {
        id: "seed-run",
        tenantId,
        taskStepId: "seed-step",
        startedAt: "2027-01-04T12:00:00.000Z",
        endedAt: "2027-01-04T12:01:00.000Z",
        result: "passed",
        output: "",
        error: null,
      });
      await world.repository.insertAiUsage({
        id: "seed-usage",
        tenantId,
        taskStepRunId: "seed-run",
        model: "gpt-6-luna",
        inputTokens: 1,
        outputTokens: 1,
        costYen: row.usedYen,
      });
      const guided = world.repository.tasks.get("task-1");
      if (!guided) {
        throw new Error("task-1 was not seeded");
      }
      world.repository.tasks.set("task-1", { ...guided, operatorGuided: true });
      await runEmployeeLoop(world.dependencies, { tenantId, employeeId });
      actual.push({
        title: row.title,
        modelName: world.calls[0]?.modelName,
      });
    }
    expect(actual).toEqual(
      cases.map((row) => ({
        title: row.title,
        modelName: row.expectedModel,
      })),
    );
  });
});

describe("runEmployeeLoop benefit-month cap", () => {
  it.each([
    {
      name: "outside benefit months",
      now: "2027-04-05T00:00:00.000Z",
      expected: "claude-sonnet-5.6",
    },
    {
      name: "program none",
      now: "2027-02-05T00:00:00.000Z",
      program: "none",
      expected: "claude-sonnet-5.6",
    },
    {
      name: "inside benefit months",
      now: "2027-02-05T00:00:00.000Z",
      program: "venueHalfMonthly",
      expected: "gpt-6-luna",
    },
  ])("$name", async ({ now, program = "venueHalfMonthly", expected }) => {
    const world = buildWorld(["task-1"], {
      clock: new TestTaskRunnerClock(new Date(now)),
    });
    world.repository.budgets.set(tenantId, {
      tenantId,
      monthlyCapYen: 72000,
      benefitProgram: program as "none" | "venueHalfMonthly",
      startMonth: "2027-01",
      endMonth: "2027-03",
    });
    world.repository.stepRuns.set("seed-run", {
      id: "seed-run",
      tenantId,
      taskStepId: "seed-step",
      startedAt: "2027-02-04T12:00:00.000Z",
      endedAt: "2027-02-04T12:01:00.000Z",
      result: "passed",
      output: "",
      error: null,
    });
    await world.repository.insertAiUsage({
      id: "seed-usage",
      tenantId,
      taskStepRunId: "seed-run",
      model: "gpt-6-luna",
      inputTokens: 1,
      outputTokens: 1,
      costYen: 72000,
    });
    const task = world.repository.tasks.get("task-1");
    if (!task) throw new Error("task missing");
    world.repository.tasks.set("task-1", { ...task, operatorGuided: true });
    await runEmployeeLoop(world.dependencies, { tenantId, employeeId });
    expect(world.calls[0]?.modelName).toBe(expected);
  });
});

describe("runEmployeeLoop cancellation", () => {
  it("holds a task canceled after the status check before starting a step and works the next task", async () => {
    const world = buildWorld(["task-1", "task-2"], {});
    const logs: string[] = [];
    world.dependencies.log = (line) => logs.push(line);
    const findTask = world.dependencies.gateway.findTask.bind(
      world.dependencies.gateway,
    );
    let findTaskCalls = 0;
    world.dependencies.gateway.findTask = async (tenant, taskId) => {
      findTaskCalls += 1;
      const current = await findTask(tenant, taskId);
      if (findTaskCalls === 2 && current) {
        const task = world.repository.tasks.get("task-1");
        if (task)
          world.repository.tasks.set("task-1", { ...task, status: "canceled" });
      }
      return current;
    };
    const startTaskStepRun = world.dependencies.gateway.startTaskStepRun.bind(
      world.dependencies.gateway,
    );
    world.dependencies.gateway.startTaskStepRun = async (input) => {
      const step = world.repository.steps.get(input.taskStepId);
      if (step?.taskId === "task-1") {
        throw new Error("仕事は作業中の仕事ではありません");
      }
      return startTaskStepRun(input);
    };

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-2"], held: ["task-1"] });
    expect(world.repository.tasks.get("task-1")?.status).toBe("canceled");
    expect(
      world.calls.filter(
        (call) => call.purpose === "work" && call.prompt.includes("task-1"),
      ),
    ).toHaveLength(0);
    expect(
      world.calls.filter(
        (call) => call.purpose === "work" && call.prompt.includes("task-2"),
      ),
    ).toHaveLength(1);
    expect(
      logs.some(
        (line) =>
          line.includes("task-1") &&
          line.includes("仕事は作業中の仕事ではありません"),
      ),
    ).toBe(true);
  });

  it("rejects when a gateway call fails while the task is still working", async () => {
    const world = buildWorld(["task-1"], {});
    const error = new Error("gateway unavailable");
    world.dependencies.gateway.startTaskStepRun = async () => {
      throw error;
    };

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).rejects.toBe(error);
    expect(world.repository.tasks.get("task-1")?.status).toBe("working");
  });

  it("holds a task canceled before finishing a step and works the next task", async () => {
    const world = buildWorld(["task-1", "task-2"], {});
    const logs: string[] = [];
    world.dependencies.log = (line) => logs.push(line);
    const finishTaskStepRun = world.dependencies.gateway.finishTaskStepRun.bind(
      world.dependencies.gateway,
    );
    let canceled = false;
    world.dependencies.gateway.finishTaskStepRun = async (input) => {
      const run = world.repository.stepRuns.get(input.taskStepRunId);
      const step = run && world.repository.steps.get(run.taskStepId);
      if (!canceled && step?.taskId === "task-1") {
        canceled = true;
        const task = world.repository.tasks.get("task-1");
        if (task)
          world.repository.tasks.set("task-1", { ...task, status: "canceled" });
        throw new Error("仕事は作業中の仕事ではありません");
      }
      return finishTaskStepRun(input);
    };

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-2"], held: ["task-1"] });
    expect(world.repository.tasks.get("task-1")?.status).toBe("canceled");
    expect(
      world.calls.filter(
        (call) => call.purpose === "work" && call.prompt.includes("task-2"),
      ),
    ).toHaveLength(1);
    expect(
      logs.some(
        (line) =>
          line.includes("task-1") &&
          line.includes("仕事は作業中の仕事ではありません"),
      ),
    ).toBe(true);
  });

  it("keeps completed steps, skips later steps, and works the next task when canceled during a step", async () => {
    let world: ReturnType<typeof buildWorld>;
    world = buildWorld(["task-1", "task-2"], {
      plan: () =>
        JSON.stringify({
          ambiguous: false,
          decisionNeeded: null,
          estimatedMinutes: 30,
          steps: [
            { kind: "work", instruction: "first" },
            { kind: "work", instruction: "second" },
          ],
        }),
      cancel: (request) => {
        if (request.purpose === "work" && request.prompt.includes("task-1")) {
          const task = world.repository.tasks.get("task-1");
          if (task)
            world.repository.tasks.set("task-1", {
              ...task,
              status: "canceled",
            });
        }
      },
    });

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-2"], held: ["task-1"] });
    expect(world.repository.tasks.get("task-1")?.status).toBe("canceled");
    expect(
      world.calls.filter(
        (call) => call.purpose === "work" && call.prompt.includes("task-1"),
      ),
    ).toHaveLength(1);
    expect(
      world.calls.filter(
        (call) => call.purpose === "work" && call.prompt.includes("task-2"),
      ),
    ).toHaveLength(2);
    const taskOneWorkStep = [...world.repository.steps.values()].find(
      (step) => step.taskId === "task-1" && step.kind === "work",
    );
    expect(
      taskOneWorkStep &&
        [...world.repository.stepRuns.values()].find(
          (run) => run.taskStepId === taskOneWorkStep.id,
        )?.output,
    ).toBe("changed the file");
  });

  it("keeps completed steps, skips the next step, and works the next task when canceled between steps", async () => {
    const world = buildWorld(["task-1", "task-2"], {
      plan: () =>
        JSON.stringify({
          ambiguous: false,
          decisionNeeded: null,
          estimatedMinutes: 30,
          steps: [
            { kind: "work", instruction: "first" },
            { kind: "work", instruction: "second" },
          ],
        }),
    });
    const findTask = world.dependencies.gateway.findTask.bind(
      world.dependencies.gateway,
    );
    let findTaskCalls = 0;
    world.dependencies.gateway.findTask = async (tenant, taskId) => {
      findTaskCalls += 1;
      if (findTaskCalls === 2) {
        const task = world.repository.tasks.get("task-1");
        if (task)
          world.repository.tasks.set("task-1", { ...task, status: "canceled" });
      }
      return findTask(tenant, taskId);
    };

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-2"], held: ["task-1"] });
    expect(world.calls.filter((call) => call.purpose === "work")).toHaveLength(
      2,
    );
    expect(world.repository.tasks.get("task-1")?.status).toBe("canceled");
  });

  it("does not start steps after cancellation during planning", async () => {
    let world: ReturnType<typeof buildWorld>;
    world = buildWorld(["task-1", "task-2"], {
      cancel: (request) => {
        if (request.purpose === "plan" && request.prompt.includes("task-1")) {
          const task = world.repository.tasks.get("task-1");
          if (task)
            world.repository.tasks.set("task-1", {
              ...task,
              status: "canceled",
            });
        }
      },
    });

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-2"], held: ["task-1"] });
    expect(world.calls.map((call) => call.purpose)).toEqual([
      "plan",
      "plan",
      "work",
      "review",
    ]);
    expect(world.repository.tasks.get("task-1")?.status).toBe("canceled");
  });

  it("never delivers a task canceled during delivery and works the next task", async () => {
    const world = buildWorld(["task-1", "task-2"], {});
    const deliverTaskResult = world.dependencies.gateway.deliverTaskResult.bind(
      world.dependencies.gateway,
    );
    world.dependencies.gateway.deliverTaskResult = async (input) => {
      const task = world.repository.tasks.get("task-1");
      if (task)
        world.repository.tasks.set("task-1", { ...task, status: "canceled" });
      return deliverTaskResult(input);
    };

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-2"], held: ["task-1"] });
    expect(world.repository.tasks.get("task-1")?.status).toBe("canceled");
    expect(world.repository.results.get("task-1")?.status).not.toBe(
      "delivered",
    );
  });

  it("consults after three delivery failures without throwing or creating another result", async () => {
    const world = buildWorld(["task-1"], {});
    let deliveryFailures = 0;
    const deliverTaskResult = world.dependencies.gateway.deliverTaskResult.bind(
      world.dependencies.gateway,
    );
    world.dependencies.gateway.deliverTaskResult = async (input) => {
      deliveryFailures += 1;
      if (deliveryFailures <= 3) {
        throw new Error("delivery service unavailable");
      }
      return deliverTaskResult(input);
    };

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: [], held: ["task-1"] });
    expect(deliveryFailures).toBe(3);
    expect(world.repository.results.size).toBe(1);
    expect(
      world.repository.reviews.every((entry) =>
        [...world.repository.results.values()].some(
          (result) => result.id === entry.review.taskResultId,
        ),
      ) &&
        new Set(
          world.repository.reviews.map(
            (entry) => `${entry.review.taskResultId}:${entry.review.reviewer}`,
          ),
        ).size === world.repository.reviews.length,
    ).toBe(true);
    expect(world.repository.consultations).toHaveLength(1);
  });

  it("does not reuse a leftover draft result when recording a revision version", async () => {
    const world = await deliveredRevisionWorld();
    world.repository.results.set("draft-v2", {
      id: "draft-v2",
      tenantId,
      taskId: "task-1",
      version: 2,
      body: "leftover draft",
      status: "draft",
      createdAt: "2027-01-05T00:02:00.000Z",
    });

    await runBoundedRevisionLoop(world);

    expect(
      [...world.repository.results.values()].map(({ id, version, status }) => ({
        id,
        version,
        status,
      })),
    ).toEqual([
      { id: expect.any(String), version: 1, status: "delivered" },
      { id: "draft-v2", version: 2, status: "draft" },
      { id: expect.any(String), version: 3, status: "delivered" },
    ]);
  });

  it("keeps an archive within the workspace archive character budget", async () => {
    const archive = "x".repeat(1_200_001);
    let snapshots = 0;
    const world = buildWorld(
      ["task-1"],
      {},
      {
        workspace: {
          directory: "/work/large-archive",
          run: async (argv) =>
            sameCommand(argv, WORKSPACE_SNAPSHOT_COMMAND)
              ? { exitCode: 0, output: `snapshot-${++snapshots}` }
              : argv.join(" ").includes("tar")
                ? { exitCode: 0, output: archive }
                : { exitCode: 0, output: "check output" },
          remove: async () => undefined,
          readBaselineSnapshot: async () => null,
          saveBaselineSnapshot: async () => undefined,
        },
      },
    );

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-1"], held: [] });
    const checkStep = [...world.repository.steps.values()].find(
      (step) => step.kind === "check",
    );
    const checkRun = checkStep
      ? [...world.repository.stepRuns.values()].find(
          (run) => run.taskStepId === checkStep.id && run.result === "passed",
        )
      : undefined;
    expect(checkRun?.output?.length).toBeLessThanOrEqual(1_200_000);
    const archiveLimit =
      employeeRunnerLoopModule as typeof employeeRunnerLoopModule & {
        WORKSPACE_ARCHIVE_MAX_CHARACTERS: number;
      };
    expect(archiveLimit.WORKSPACE_ARCHIVE_MAX_CHARACTERS).toBe(1_200_000);
  });

  it("fails the check when the workspace archive command exits non-zero", async () => {
    const failingWorkspace: TaskWorkspace = {
      directory: "/work/archive-fails",
      run: async (argv) =>
        sameCommand(argv, WORKSPACE_SNAPSHOT_COMMAND)
          ? { exitCode: 0, output: "snapshot-1" }
          : argv.join(" ").includes("tar")
            ? { exitCode: 2, output: "tar: write error" }
            : { exitCode: 0, output: "check output" },
      remove: async () => undefined,
      readBaselineSnapshot: async () => null,
      saveBaselineSnapshot: async () => undefined,
    };
    const world = buildWorld(["task-1"], {}, { workspace: failingWorkspace });

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: [], held: ["task-1"] });
    expect(
      [...world.repository.stepRuns.values()].some((run) =>
        run.error?.includes("作業の場所を保存できません"),
      ),
    ).toBe(true);
  });

  it("consults instead of working when a lost workspace has no saved oversized archive", async () => {
    const oversizedArchive = "x".repeat(1_200_001);
    let snapshots = 0;
    const initialWorkspace: TaskWorkspace = {
      directory: "/work/oversized-archive",
      run: async (argv) =>
        sameCommand(argv, WORKSPACE_SNAPSHOT_COMMAND)
          ? { exitCode: 0, output: `snapshot-${++snapshots}` }
          : argv.join(" ").includes("tar")
            ? { exitCode: 0, output: oversizedArchive }
            : { exitCode: 0, output: "check output" },
      remove: async () => undefined,
      readBaselineSnapshot: async () => null,
      saveBaselineSnapshot: async () => undefined,
    };
    const world = buildWorld(
      ["task-1"],
      {},
      {
        workspace: initialWorkspace,
        pipeline: { ...engineerPipeline, checkCommand: ["sh", "-c", "true"] },
      },
    );
    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: ["task-1"], held: [] });

    const checkStep = [...world.repository.steps.values()].find(
      (step) => step.kind === "check",
    );
    const checkRun = checkStep
      ? [...world.repository.stepRuns.values()].find(
          (run) => run.taskStepId === checkStep.id && run.result === "passed",
        )
      : undefined;
    if (!checkRun?.output) throw new Error("initial check output missing");
    const checkOutput = JSON.parse(checkRun.output) as {
      workspaceArchive?: string;
      workspaceSnapshot?: string;
    };
    expect(checkOutput.workspaceArchive).toBeUndefined();

    const task = world.repository.tasks.get("task-1");
    const previousResult = [...world.repository.results.values()][0];
    if (!task || !previousResult) throw new Error("initial delivery missing");
    world.repository.tasks.set("task-1", { ...task, status: "waiting" });
    world.repository.revisionRequests.push({
      id: "revision-without-archive",
      tenantId,
      taskResultId: previousResult.id,
      startLine: 1,
      endLine: 1,
      body: "Revise the first line",
      requestedByUserId: "owner",
      resolvedTaskResultId: null,
      round: null,
      createdAt: "2027-01-05T00:01:00.000Z",
    });

    let workCalls = 0;
    const revisionWorkspace: TaskWorkspace = {
      directory: "/work/new-empty-workspace",
      run: async (argv) =>
        sameCommand(argv, WORKSPACE_SNAPSHOT_COMMAND)
          ? { exitCode: 0, output: `new-snapshot-${++snapshots}` }
          : { exitCode: 0, output: "check output" },
      remove: async () => undefined,
      readBaselineSnapshot: async () => null,
      saveBaselineSnapshot: async () => undefined,
    };
    world.dependencies.workspaces = {
      create: async () => revisionWorkspace,
      open: async () => null,
    };
    world.dependencies.models["gpt-6-luna"] = new ScriptedEmployeeAiModel(
      async (request) => {
        if (request.purpose === "work") workCalls += 1;
        if (request.purpose === "plan") return passingPlan();
        if (request.purpose === "review") {
          return JSON.stringify({ passed: true, findings: [] });
        }
        return "changed the file";
      },
      1,
    );

    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toEqual({ delivered: [], held: ["task-1"] });
    expect(workCalls).toBe(0);
    expect(world.repository.consultations).toHaveLength(1);

    const taskAfterConsultation = world.repository.tasks.get("task-1");
    if (!taskAfterConsultation) throw new Error("task was not seeded");
    world.repository.tasks.set("task-1", {
      ...taskAfterConsultation,
      status: "working",
    });
    await expect(
      runEmployeeLoop(world.dependencies, { tenantId, employeeId }),
    ).resolves.toMatchObject({ held: ["task-1"] });
    expect(workCalls).toBe(0);
  });
});

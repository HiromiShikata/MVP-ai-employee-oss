import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ScriptedEmployeeAiModel } from "@/adapter/ai/scriptedEmployeeAiModel";
import type { Actor } from "@/domain/entity/actor";
import type { EmployeeAiModelName } from "@/domain/entity/employeeAiModel";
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

import {
  type EmployeeRunnerDependencies,
  runEmployeeLoop,
  WORKSPACE_FILES_SNAPSHOT_COMMAND,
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
      readFile: async () => {
        throw new Error("not used by this test");
      },
      writeFile: async () => {
        throw new Error("not used by this test");
      },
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
        readFile: async (relativePath: string) =>
          readFileSync(join(directory, relativePath), "utf8"),
        writeFile: async (relativePath: string, content: string) =>
          writeFileSync(join(directory, relativePath), content),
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

class RecordingWorkspaceFactory implements TaskWorkspaceFactory {
  public readonly createdFor: string[] = [];
  public readonly openedFor: string[] = [];
  public readonly removedFor: string[] = [];
  public readonly restoredFiles: { path: string; content: string }[] = [];
  public readonly openReturnsNull: boolean;
  public readonly savedBaselineSnapshot: string | null;
  public readonly savedWorkspaceSnapshot: string | null;
  public readonly currentSnapshot: string | null;
  private workspace: TaskWorkspace | null = null;

  public constructor(
    options: {
      openReturnsNull?: boolean;
      savedBaselineSnapshot?: string | null;
      savedWorkspaceSnapshot?: string | null;
      currentSnapshot?: string | null;
    } = {},
  ) {
    this.openReturnsNull = options.openReturnsNull ?? false;
    this.savedBaselineSnapshot = options.savedBaselineSnapshot ?? "snapshot-0";
    this.savedWorkspaceSnapshot =
      options.savedWorkspaceSnapshot ?? JSON.stringify({ files: [] });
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
        if (sameCommand(argv, WORKSPACE_SNAPSHOT_COMMAND)) {
          snapshots += 1;
          return {
            exitCode: 0,
            output: this.currentSnapshot ?? `snapshot-${snapshots}`,
          };
        }
        if (sameCommand(argv, WORKSPACE_FILES_SNAPSHOT_COMMAND)) {
          return {
            exitCode: 0,
            output: JSON.stringify({ files: [] }),
          };
        }
        return { exitCode: 0, output: "check output" };
      },
      remove: async () => {
        this.removedFor.push(taskId);
      },
      readFile: async () => {
        throw new Error("not used by this test");
      },
      writeFile: async (path, content) => {
        this.restoredFiles.push({ path, content });
      },
      readBaselineSnapshot: async () => this.savedBaselineSnapshot,
      saveBaselineSnapshot: async () => undefined,
      readWorkspaceSnapshot: async () => this.savedWorkspaceSnapshot,
      saveWorkspaceSnapshot: async () => undefined,
    };
  }
}

class MethodSnapshotWorkspaceFactory implements TaskWorkspaceFactory {
  public readonly savedSnapshots: string[] = [];
  private readonly inner: RecordingWorkspaceFactory;
  private readonly saveWorkspaceSnapshotError: Error | null;

  public constructor(
    inner: RecordingWorkspaceFactory,
    saveWorkspaceSnapshotError: Error | null = null,
  ) {
    this.inner = inner;
    this.saveWorkspaceSnapshotError = saveWorkspaceSnapshotError;
  }

  public async create(taskId: string): Promise<TaskWorkspace> {
    return new MethodSnapshotWorkspace(
      await this.inner.create(taskId),
      this.savedSnapshots,
      this.saveWorkspaceSnapshotError,
    );
  }

  public async open(taskId: string): Promise<TaskWorkspace | null> {
    const workspace = await this.inner.open(taskId);
    return workspace === null
      ? null
      : new MethodSnapshotWorkspace(
          workspace,
          this.savedSnapshots,
          this.saveWorkspaceSnapshotError,
        );
  }
}

class MethodSnapshotWorkspace implements TaskWorkspace {
  public readonly directory: string;
  private readonly inner: TaskWorkspace;
  private readonly savedSnapshots: string[];
  private readonly saveWorkspaceSnapshotError: Error | null;

  public constructor(
    inner: TaskWorkspace,
    savedSnapshots: string[],
    saveWorkspaceSnapshotError: Error | null,
  ) {
    this.directory = inner.directory;
    this.inner = inner;
    this.savedSnapshots = savedSnapshots;
    this.saveWorkspaceSnapshotError = saveWorkspaceSnapshotError;
  }

  public run(argv: readonly string[]) {
    return this.inner.run(argv);
  }

  public readFile(relativePath: string) {
    return this.inner.readFile(relativePath);
  }

  public writeFile(relativePath: string, content: string) {
    return this.inner.writeFile(relativePath, content);
  }

  public remove() {
    return this.inner.remove();
  }

  public readBaselineSnapshot() {
    return this.inner.readBaselineSnapshot();
  }

  public saveBaselineSnapshot(snapshot: string) {
    return this.inner.saveBaselineSnapshot(snapshot);
  }

  public readWorkspaceSnapshot() {
    return this.inner.readWorkspaceSnapshot?.() ?? Promise.resolve(null);
  }

  public saveWorkspaceSnapshot(snapshot: string): Promise<void> {
    if (this.saveWorkspaceSnapshotError !== null) {
      return Promise.reject(this.saveWorkspaceSnapshotError);
    }
    this.savedSnapshots.push(snapshot);
    return Promise.resolve();
  }
}

describe("runEmployeeLoop engineer workspace", () => {
  it("saves the work snapshot through a workspace whose methods rely on their own instance", async () => {
    const world = buildWorld(["task-1"], {});
    const workspaces = new RecordingWorkspaceFactory();
    const methodWorkspaces = new MethodSnapshotWorkspaceFactory(workspaces);

    const outcome = await runEmployeeLoop(
      { ...world.dependencies, workspaces: methodWorkspaces },
      { tenantId, employeeId },
    );

    expect(outcome.delivered).toEqual(["task-1"]);
    expect(methodWorkspaces.savedSnapshots.length).toBeGreaterThan(0);
  });

  it("keeps the workspace and consults the operator after repeated snapshot save failures", async () => {
    const world = buildWorld(["task-1"], {});
    const workspaces = new RecordingWorkspaceFactory({
      savedWorkspaceSnapshot: "durable-snapshot",
    });
    const methodWorkspaces = new MethodSnapshotWorkspaceFactory(
      workspaces,
      new Error("snapshot exceeds 128 KB"),
    );

    const outcome = await runEmployeeLoop(
      { ...world.dependencies, workspaces: methodWorkspaces },
      { tenantId, employeeId },
    );

    expect(outcome).toEqual({ delivered: [], held: ["task-1"] });
    expect(workspaces.removedFor).toEqual([]);
    expect(workspaces.savedWorkspaceSnapshot).toBe("durable-snapshot");
    expect(await workspaces.open("task-1")).not.toBeNull();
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
    expect(failedRuns).toHaveLength(3);
    expect(failedRuns.every((run) => run.outcome === "failed")).toBe(true);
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

  it("does not rerun a completed work step when the workspace is lost before checks pass", async () => {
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
      savedWorkspaceSnapshot: JSON.stringify({
        files: [{ path: "result.txt", content: "completed" }],
      }),
    });

    const outcome = await runEmployeeLoop(
      { ...world.dependencies, workspaces },
      { tenantId, employeeId },
    );

    expect(outcome).toEqual({ delivered: ["task-1"], held: [] });
    expect(world.calls.map((call) => call.purpose)).toEqual(["review"]);
    expect(world.calls.filter((call) => call.purpose === "work")).toHaveLength(
      0,
    );
    expect(workspaces.restoredFiles).toEqual([
      { path: "result.txt", content: "completed" },
    ]);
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
      readFile: async () => {
        throw new Error("not used by this test");
      },
      writeFile: async () => {
        throw new Error("not used by this test");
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
});

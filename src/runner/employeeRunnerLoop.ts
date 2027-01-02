import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type {
  EmployeeAiModelName,
  EmployeeAiPurpose,
} from "@/domain/entity/employeeAiModel";
import type { OperatorConsultationReason } from "@/domain/entity/operatorConsultation";
import type { Task } from "@/domain/entity/task";
import {
  chooseEmployeeAiModel,
  nextStepToRun,
  operatorConsultationReasonOf,
} from "@/domain/entity/taskRunnerRules";
import type { TaskStep } from "@/domain/entity/taskStep";
import type { TaskStepRun } from "@/domain/entity/taskStepRun";
import {
  isTenantBenefitActive,
  jstMonthRangeIso,
  tenantAiBudgetStateOf,
} from "@/domain/entity/tenantAiBudget";
import type {
  EmployeeAiJsonSchema,
  EmployeeAiModel,
} from "@/domain/usecase/adapter-interface/employeeAiModel";
import type {
  TaskWorkspace,
  TaskWorkspaceFactory,
} from "@/domain/usecase/adapter-interface/taskWorkspace";
import {
  type PlanReply,
  parsePlanReply,
  parseReviewReply,
  parseSupportAnswerReply,
  type SupportAnswer,
} from "./employeeReplies";
import {
  PLAN_REPLY_SCHEMA,
  REVIEW_REPLY_SCHEMA,
  SUPPORT_ANSWER_REPLY_SCHEMA,
} from "./employeeReplySchemas";
import type {
  RunnerGateway,
  RunnerReviewInput,
  RunnerUsage,
} from "./runnerGateway";
import {
  type MutationCheck,
  requiredReviewersOf,
  type TaskPipeline,
} from "./taskPipelines";

export type EmployeeRunnerDependencies = {
  gateway: RunnerGateway;
  models: Record<EmployeeAiModelName, EmployeeAiModel>;
  workspaces: TaskWorkspaceFactory;
  pipelines: readonly TaskPipeline[];
  now: () => Date;
  log: (line: string) => void;
  /**
   * Archive the workspace at each passed check so a later revision can restore it.
   * Off unless the task revision feature is enabled, so normal checks do not archive.
   */
  archiveWorkspaces?: boolean;
};

export type EmployeeRunOutcome = { delivered: string[]; held: string[] };

export const WORKSPACE_ARCHIVE_MAX_CHARACTERS = 1_200_000;

type CheckedReview = {
  reviewer: string;
  passed: boolean;
  findings: RunnerReviewInput["findings"];
};
type CheckOutput = {
  passed: boolean;
  reviews: CheckedReview[];
  workspaceSnapshot?: string;
  workspaceArchive?: string;
};

type StepExecution =
  | { kind: "passed"; output: string; usages: RunnerUsage[] }
  | { kind: "rejected"; output: string; usages: RunnerUsage[] }
  | {
      kind: "consult";
      reason: OperatorConsultationReason;
      body: string;
      output: string;
      usages: RunnerUsage[];
    };

export async function runEmployeeLoop(
  deps: EmployeeRunnerDependencies,
  input: { tenantId: string; employeeId: string },
): Promise<EmployeeRunOutcome> {
  const outcome: EmployeeRunOutcome = { delivered: [], held: [] };
  for (;;) {
    const claimed = await deps.gateway.claimNextTask(
      input.tenantId,
      input.employeeId,
    );
    if (!claimed) {
      return outcome;
    }
    const finished = await workOnTask(deps, input.tenantId, claimed.task);
    if (finished === "delivered") {
      if (!outcome.delivered.includes(claimed.task.id)) {
        outcome.delivered.push(claimed.task.id);
      }
    } else {
      outcome.held.push(claimed.task.id);
    }
    deps.log(`task ${claimed.task.id}: ${finished}`);
  }
}

function pipelineOf(
  deps: EmployeeRunnerDependencies,
  taskTypeId: string,
): TaskPipeline {
  const pipeline = deps.pipelines.find(
    (candidate) => candidate.taskTypeId === taskTypeId,
  );
  if (!pipeline) {
    throw new Error(`仕事の種類の進め方が設定されていません: ${taskTypeId}`);
  }
  return pipeline;
}

async function planWithMalformedReplyHandling(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  task: Task,
  usages: RunnerUsage[],
  plan: () => Promise<{ plan: PlanReply }>,
): Promise<PlanReply | null> {
  try {
    return (await plan()).plan;
  } catch (error) {
    await raise(
      deps,
      tenantId,
      task.id,
      "repeatedStepFailure",
      `計画の応答が形の規則に合いませんでした: ${messageOf(error)}`,
      usages,
    );
    return null;
  }
}

async function workOnTask(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  claimedTask: Task,
): Promise<"delivered" | "held"> {
  if (claimedTask.taskTypeId === null)
    throw new Error("仕事の種類がありません");
  const pipeline = pipelineOf(deps, claimedTask.taskTypeId);
  let pendingUsages: RunnerUsage[] = [];
  let roundStartedAt = claimedTask.startedAt
    ? new Date(claimedTask.startedAt)
    : deps.now();
  let steps = await deps.gateway.listSteps(tenantId, claimedTask.id);
  const resumed = steps.length > 0;
  const revision = await revisionRoundOf(deps, tenantId, claimedTask.id);
  const revisionStepsExist = steps.some(
    (step) => revision !== null && (step.round ?? 0) === revision.round,
  );
  if (
    revision !== null &&
    claimedTask.status === "working" &&
    !revisionStepsExist
  ) {
    const planningUsages: RunnerUsage[] = [];
    const planned = await planWithMalformedReplyHandling(
      deps,
      tenantId,
      claimedTask,
      planningUsages,
      () =>
        planRevisionTask(deps, tenantId, claimedTask, revision, planningUsages),
    );
    if (planned === null) return "held";
    const currentAfterRevisionPlan = await deps.gateway.findTask(
      tenantId,
      claimedTask.id,
    );
    if (!currentAfterRevisionPlan) {
      throw new Error(`仕事が見つかりません: ${claimedTask.id}`);
    }
    if (currentAfterRevisionPlan.status !== "working") {
      return "held";
    }
    const reason = operatorConsultationReasonOf({
      stepRunFailures: 0,
      checkFailures: 0,
      ambiguousRequest: planned.ambiguous,
      decisionNeeded: planned.decisionNeeded,
      elapsedMinutes: 0,
      estimatedMinutes: planned.estimatedMinutes,
    });
    if (reason) {
      await raise(
        deps,
        tenantId,
        claimedTask.id,
        reason,
        `直しの計画で止めました: ${reason}`,
        planningUsages,
      );
      return "held";
    }
    pendingUsages = planningUsages;
    roundStartedAt = deps.now();
    steps = await deps.gateway.planTaskRevisionSteps({
      tenantId,
      taskId: claimedTask.id,
      estimatedMinutes: planned.estimatedMinutes,
      steps: [
        ...planned.workInstructions.map((instruction) => ({
          kind: "work" as const,
          instruction,
        })),
        { kind: "check" as const, instruction: "検査する" },
        { kind: "deliver" as const, instruction: "届ける" },
      ],
      revisionRequestIds: revision.requests.map((request) => request.id),
    });
  }
  if (revision !== null && revisionStepsExist) {
    roundStartedAt = await revisionRoundStartedAt(
      deps,
      tenantId,
      steps,
      revision.round,
    );
  }
  if (steps.length === 0) {
    const planningUsages: RunnerUsage[] = [];
    const planned = await planWithMalformedReplyHandling(
      deps,
      tenantId,
      claimedTask,
      planningUsages,
      () => planTask(deps, tenantId, claimedTask, planningUsages),
    );
    if (planned === null) return "held";
    pendingUsages = planningUsages;
    roundStartedAt = deps.now();
    const reason = operatorConsultationReasonOf({
      stepRunFailures: 0,
      checkFailures: 0,
      ambiguousRequest: planned.ambiguous,
      decisionNeeded: planned.decisionNeeded,
      elapsedMinutes: 0,
      estimatedMinutes: planned.estimatedMinutes,
    });
    if (reason) {
      await raise(
        deps,
        tenantId,
        claimedTask.id,
        reason,
        `計画の段階で止めました: ${reason}${readingsTextOf(reason, planned.readings)}`,
        planningUsages,
      );
      return "held";
    }
    const current = await deps.gateway.findTask(tenantId, claimedTask.id);
    if (!current) {
      throw new Error(`仕事が見つかりません: ${claimedTask.id}`);
    }
    if (current.status !== "working") {
      return "held";
    }
    steps = await deps.gateway.planTaskSteps({
      tenantId,
      taskId: claimedTask.id,
      estimatedMinutes: planned.estimatedMinutes,
      steps: [
        ...planned.workInstructions.map((instruction) => ({
          kind: "work" as const,
          instruction,
        })),
        { kind: "check", instruction: "検査する" },
        { kind: "deliver", instruction: "届ける" },
      ],
    });
  }
  let workspace: TaskWorkspace | null = null;
  let baselineSnapshot: string | null = null;
  try {
    if (pipeline.kind === "engineer") {
      workspace = resumed
        ? await deps.workspaces.open(claimedTask.id)
        : await deps.workspaces.create(claimedTask.id);
      if (workspace === null) {
        workspace = await deps.workspaces.create(claimedTask.id);
        baselineSnapshot = await snapshotOf(workspace);
        const persistedSteps =
          deps.archiveWorkspaces === true
            ? await deps.gateway.listSteps(tenantId, claimedTask.id)
            : [];
        const previousSnapshot = await previousWorkspaceSnapshot(
          deps,
          tenantId,
          persistedSteps,
          revision?.round ?? 0,
        );
        const previousArchive = await previousWorkspaceArchive(
          deps,
          tenantId,
          persistedSteps,
          revision?.round ?? 0,
        );
        if (revision !== null && previousArchive === null) {
          await workspace.remove();
          workspace = null;
          await raise(
            deps,
            tenantId,
            claimedTask.id,
            "sourceMissing",
            "直す仕事の前の作業場所を復元できないため止めました",
          );
          return "held";
        }
        if (previousArchive !== null) {
          await restoreWorkspaceArchive(workspace, previousArchive);
          baselineSnapshot = previousSnapshot ?? baselineSnapshot;
        }
        await workspace.saveBaselineSnapshot(baselineSnapshot);
        steps = await deps.gateway.listSteps(tenantId, claimedTask.id);
        const currentRound = revision?.round ?? 0;
        const currentRoundSteps = steps.filter(
          (step) => (step.round ?? 0) === currentRound,
        );
        const checkStep = currentRoundSteps.find(
          (step) => step.kind === "check",
        );
        if (checkStep?.status !== "done") {
          await deps.gateway.reopenTaskSteps({
            tenantId,
            taskId: claimedTask.id,
            taskStepIds: currentRoundSteps
              .filter((step) => step.status === "done")
              .map((step) => step.id),
          });
        }
      } else if (resumed) {
        baselineSnapshot = await workspace.readBaselineSnapshot();
        if (baselineSnapshot === null) {
          baselineSnapshot = await snapshotOf(workspace);
          await workspace.saveBaselineSnapshot(baselineSnapshot);
        }
      } else {
        baselineSnapshot = await snapshotOf(workspace);
        await workspace.saveBaselineSnapshot(baselineSnapshot);
      }
    }
    for (;;) {
      const current = await deps.gateway.findTask(tenantId, claimedTask.id);
      if (!current) {
        throw new Error(`仕事が見つかりません: ${claimedTask.id}`);
      }
      if (current.status !== "working") {
        return "held";
      }
      const allSteps = await deps.gateway.listSteps(tenantId, claimedTask.id);
      const activeRound = revision?.round ?? 0;
      const roundSteps = allSteps.filter(
        (candidate) => (candidate.round ?? 0) === activeRound,
      );
      const step = nextStepToRun(roundSteps);
      if (!step) {
        await workspace?.remove();
        return "delivered";
      }
      const before = await consultReasonBeforeStep(
        deps,
        tenantId,
        { ...current, startedAt: roundStartedAt.toISOString() },
        step,
        roundSteps,
      );
      if (before) {
        await raise(
          deps,
          tenantId,
          current.id,
          before,
          `同じ仕事が止まりました: ${before}`,
        );
        return "held";
      }
      const run = await deps.gateway.startTaskStepRun({
        tenantId,
        taskStepId: step.id,
      });
      const usages: RunnerUsage[] = [...pendingUsages];
      pendingUsages = [];
      let execution: StepExecution;
      try {
        execution = await executeStep({
          deps,
          tenantId,
          task: current,
          pipeline,
          step,
          allSteps: roundSteps,
          revision,
          workspace,
          baselineSnapshot,
          usages,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await deps.gateway.finishTaskStepRun({
          tenantId,
          taskStepRunId: run.id,
          outcome: "failed",
          result: "",
          error: message,
          usages,
        });
        deps.log(`step ${step.id} failed: ${message}`);
        continue;
      }
      if (execution.kind === "consult") {
        await deps.gateway.finishTaskStepRun({
          tenantId,
          taskStepRunId: run.id,
          outcome: "passed",
          result: execution.output,
          error: null,
          usages: execution.usages,
        });
        await deps.gateway.reopenTaskSteps({
          tenantId,
          taskId: current.id,
          taskStepIds: [step.id],
        });
        await raise(
          deps,
          tenantId,
          current.id,
          execution.reason,
          execution.body,
        );
        return "held";
      }
      if (execution.kind === "rejected") {
        await deps.gateway.finishTaskStepRun({
          tenantId,
          taskStepRunId: run.id,
          outcome: "failed",
          result: execution.output,
          error: null,
          usages: execution.usages,
        });
        await deps.gateway.reopenTaskSteps({
          tenantId,
          taskId: current.id,
          taskStepIds: roundSteps
            .filter(
              (candidate) =>
                candidate.kind === "work" && candidate.status === "done",
            )
            .map((candidate) => candidate.id),
        });
        continue;
      }
      await deps.gateway.finishTaskStepRun({
        tenantId,
        taskStepRunId: run.id,
        outcome: "passed",
        result: execution.output,
        error: null,
        usages: execution.usages,
      });
      if (step.kind === "deliver") {
        await workspace?.remove();
        return "delivered";
      }
    }
  } catch (error) {
    const status = await deps.gateway
      .findTask(tenantId, claimedTask.id)
      .then((task) => task?.status ?? null)
      .catch(() => null);
    if (status !== "canceled") {
      await workspace?.remove();
      throw error;
    }
    deps.log(
      `task ${claimedTask.id} failed after cancellation: ${messageOf(error)}`,
    );
    return "held";
  }
}

async function raise(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  taskId: string,
  reason: OperatorConsultationReason,
  body: string,
  usages: RunnerUsage[] = [],
): Promise<void> {
  await deps.gateway.raiseOperatorConsultation({
    tenantId,
    taskId,
    reason,
    body,
    usages,
  });
}

async function consultReasonBeforeStep(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  task: Task,
  step: TaskStep,
  allSteps: TaskStep[],
): Promise<OperatorConsultationReason | null> {
  const stepRuns = await deps.gateway.listStepRuns(tenantId, step.id);
  const stepRunFailures = stepRuns.filter(
    (run) => run.result === "failed" && run.error !== null,
  ).length;
  let checkFailures = 0;
  for (const checkStep of allSteps.filter(
    (candidate) => candidate.kind !== "work",
  )) {
    const runs = await deps.gateway.listStepRuns(tenantId, checkStep.id);
    checkFailures += runs.filter(
      (run) => run.result === "failed" && run.error === null,
    ).length;
  }
  const elapsedMinutes =
    task.startedAt == null
      ? 0
      : (deps.now().getTime() - new Date(task.startedAt ?? 0).getTime()) /
        60_000;
  return operatorConsultationReasonOf({
    stepRunFailures,
    checkFailures,
    ambiguousRequest: false,
    decisionNeeded: null,
    elapsedMinutes,
    estimatedMinutes: task.estimatedMinutes ?? 0,
  });
}

async function planTask(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  task: Task,
  usages: RunnerUsage[],
): Promise<{ plan: PlanReply }> {
  if (task.taskTypeId === null) throw new Error("仕事の種類がありません");
  const pipeline = pipelineOf(deps, task.taskTypeId);
  const prompt = [
    "次の仕事を工程に分けてください。JSON だけで答えてください。",
    `title: ${task.title}`,
    `body: ${task.body}`,
    ...(pipeline.kind === "support"
      ? [`sources: ${JSON.stringify(pipeline.sources)}`]
      : []),
    "工程には、外部のウェブや資料を確認する手順を含めないでください。作業は与えられた資料と仕事の本文だけで行います。",
    "ambiguous は、依頼の文が 2 通り以上に読め、読み方ごとに違う作業になる場合だけ true にしてください。true のときは readings に、その読み方を 2 つ以上書いてください。2 つ書けないなら ambiguous は false にしてください。資料に答えがないことは ambiguous の理由にしないでください（それは作業の段階で扱います）。",
    "返金、値引き、支払いの約束など金銭の決定、契約の締結や変更、個人情報の取り扱いの決定が要る仕事は、ambiguous を false にして decisionNeeded に money、contract、personalData のどれかを入れてください。資料に書かれた情報を尋ねるだけの仕事は decisionNeeded を null にしてください。",
    `format: {"ambiguous": boolean, "readings": string[], "decisionNeeded": null | "money" | "contract" | "personalData", "estimatedMinutes": number, "steps": [{"kind": "work", "instruction": string}]}`,
  ].join("\n");
  const { value } = await completeReply({
    deps,
    tenantId,
    task,
    purpose: "plan",
    prompt,
    schema: PLAN_REPLY_SCHEMA,
    workingDirectory: null,
    usages,
    parse: parsePlanReply,
    what: "計画",
  });
  return { plan: value };
}

type RevisionRound = {
  round: number;
  previousBody: string;
  requests: {
    id: string;
    startLine: number | null;
    endLine: number | null;
    targetText: string;
    body: string;
  }[];
};

async function revisionRoundOf(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  taskId: string,
): Promise<RevisionRound | null> {
  const requests = (
    await deps.gateway.listRevisionRequests(tenantId, taskId)
  ).filter((request) => request.resolvedTaskResultId === null);
  if (requests.length === 0) return null;
  const steps = await deps.gateway.listSteps(tenantId, taskId);
  const assignedRounds = requests
    .map((request) => request.round ?? null)
    .filter((round): round is number => round !== null);
  const maximumStepRound = steps.reduce(
    (maximum, step) => Math.max(maximum, step.round ?? 0),
    0,
  );
  const results = await deps.gateway.listResults(tenantId, taskId);
  const completedRound =
    maximumStepRound > 0 &&
    results.some(
      (result) =>
        result.round === maximumStepRound && result.status === "delivered",
    );
  const persistedRound =
    assignedRounds.length > 0
      ? Math.max(...assignedRounds)
      : completedRound
        ? maximumStepRound + 1
        : maximumStepRound;
  const round =
    persistedRound > 0
      ? persistedRound
      : Math.max(...steps.map((step) => step.round ?? 0), 0) + 1;
  const result =
    results
      .filter((candidate) => candidate.status === "delivered")
      .sort((left, right) => right.version - left.version)[0] ?? null;
  if (!result) return null;
  const roundRequests = requests.filter((request) =>
    assignedRounds.length > 0
      ? (request.round ?? null) === round
      : (request.round ?? null) === null,
  );
  return {
    round,
    previousBody: result.body,
    requests: roundRequests.map((request) => ({
      ...request,
      targetText:
        request.startLine !== null && request.endLine !== null
          ? (results
              .find((candidate) => candidate.id === request.taskResultId)
              ?.body.split(/\r\n|\n/)
              .slice(request.startLine - 1, request.endLine)
              .join("\n") ?? "")
          : "",
    })),
  };
}

async function revisionRoundStartedAt(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  steps: TaskStep[],
  round: number,
): Promise<Date> {
  const starts: string[] = [];
  for (const step of steps.filter(
    (candidate) => (candidate.round ?? 0) === round,
  )) {
    starts.push(
      ...(await deps.gateway.listStepRuns(tenantId, step.id)).map(
        (run) => run.startedAt,
      ),
    );
  }
  const earliest = starts.sort()[0];
  return earliest ? new Date(earliest) : deps.now();
}

async function planRevisionTask(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  task: Task,
  round: RevisionRound,
  usages: RunnerUsage[],
): Promise<{ plan: PlanReply }> {
  const { value } = await completeReply({
    deps,
    tenantId,
    task,
    purpose: "plan",
    prompt: [
      "成果の直しを工程に分けてください。JSON だけで答えてください。",
      `title: ${task.title}`,
      `body: ${task.body}`,
      `previous version (first version): ${round.previousBody}`,
      `revision requests: ${JSON.stringify(round.requests.map(({ startLine, endLine, targetText, body }) => ({ startLine, endLine, targetText, body })))}`,
      "revision request line numbers refer to the previous version text above.",
      "直す行は指定された範囲だけにし、指定されていない他の行は一字一句そのまま残してください。previous version はお客様に届けた成果の全文です。作業工程では、作業場所のファイルを実際に直したうえで、previous version の全文を指定された行だけ変更した完成後の成果を、説明文を足さずにそのまま応答してください。",
      'format: {"ambiguous": false, "readings": [], "decisionNeeded": null, "estimatedMinutes": number, "steps": [{"kind": "work", "instruction": string}]}',
    ].join("\n"),
    schema: PLAN_REPLY_SCHEMA,
    workingDirectory: null,
    usages,
    parse: parsePlanReply,
    what: "直しの計画",
  });
  return { plan: value };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function readingsTextOf(
  reason: OperatorConsultationReason,
  readings: string[],
): string {
  if (reason !== "ambiguousRequest" || readings.length === 0) {
    return "";
  }
  return ` 読み方の候補: ${readings.map((reading, index) => `${index + 1}) ${reading}`).join(" ")}。お客様への選択肢の付いた質問にしてください。`;
}

async function completeReply<T>(input: {
  deps: EmployeeRunnerDependencies;
  tenantId: string;
  task: Task;
  purpose: EmployeeAiPurpose;
  prompt: string;
  schema: EmployeeAiJsonSchema;
  workingDirectory: string | null;
  usages: RunnerUsage[];
  parse: (text: string) => T;
  what: string;
}): Promise<{ value: T; text: string }> {
  const first = await callAi(
    input.deps,
    input.tenantId,
    input.task,
    input.purpose,
    input.prompt,
    input.workingDirectory,
    input.usages,
    input.schema,
  );
  try {
    return { value: input.parse(first), text: first };
  } catch (firstError) {
    const second = await callAi(
      input.deps,
      input.tenantId,
      input.task,
      input.purpose,
      [
        input.prompt,
        `前回の応答は形が違いました: ${messageOf(firstError)}`,
        "同じ仕事について、format の形を守って JSON だけで答え直してください。",
      ].join("\n"),
      input.workingDirectory,
      input.usages,
      input.schema,
    );
    try {
      return { value: input.parse(second), text: second };
    } catch (secondError) {
      throw new Error(
        `AI の${input.what}の応答の形が 2 回とも違いました（2 回目: ${messageOf(secondError)}）。1 回目の返事: ${first} ／ 2 回目の返事: ${second}`,
      );
    }
  }
}

async function callAi(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  task: Task,
  purpose: EmployeeAiPurpose,
  prompt: string,
  workingDirectory: string | null,
  usages: RunnerUsage[],
  outputSchema: EmployeeAiJsonSchema | null = null,
): Promise<string> {
  const modelName = await chooseModelName(deps, tenantId, task, usages);
  const model = deps.models[modelName];
  const reply = await model.complete({
    modelName,
    purpose,
    prompt,
    workingDirectory,
    outputSchema,
  });
  usages.push({
    model: modelName,
    inputTokens: reply.inputTokens,
    outputTokens: reply.outputTokens,
    costYen: reply.costYen,
  });
  return reply.text;
}

async function chooseModelName(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  task: Task,
  inFlight: RunnerUsage[],
): Promise<EmployeeAiModelName> {
  const budget = await deps.gateway.findTenantBudget(tenantId);
  const { fromIso, toIso } = jstMonthRangeIso(deps.now());
  const costs = await deps.gateway.listAiUsageCosts(tenantId, fromIso, toIso);
  const usedYen =
    costs.reduce((total, row) => total + row.costYen, 0) +
    inFlight.reduce((total, usage) => total + usage.costYen, 0);
  const capReached =
    budget !== null &&
    isTenantBenefitActive(budget, deps.now()) &&
    tenantAiBudgetStateOf({
      monthlyCapYen: budget.monthlyCapYen,
      usedYen,
    }).capReached;
  const checkFailures = await countCheckFailures(deps, tenantId, task.id);
  const operatorSelected = await deps.gateway.findEmployeeSelectedAiModel(
    tenantId,
    task.employeeId,
  );
  return chooseEmployeeAiModel({
    checkFailures,
    operatorGuided: task.operatorGuided ?? false,
    capReached,
    operatorSelected,
  });
}

async function countCheckFailures(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  taskId: string,
): Promise<number> {
  const steps = await deps.gateway.listSteps(tenantId, taskId);
  let count = 0;
  for (const step of steps.filter((candidate) => candidate.kind !== "work")) {
    const runs = await deps.gateway.listStepRuns(tenantId, step.id);
    count += runs.filter(
      (run) => run.result === "failed" && run.error === null,
    ).length;
  }
  return count;
}

async function latestPassedOutput(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  step: TaskStep,
): Promise<string | null> {
  const runs = await deps.gateway.listStepRuns(tenantId, step.id);
  const passed = runs.filter(
    (run) => run.result === "passed" && run.output !== null,
  );
  return passed[passed.length - 1]?.output ?? null;
}

async function latestRejectedOutput(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  steps: TaskStep[],
): Promise<CheckOutput | null> {
  let latest: TaskStepRun | null = null;
  for (const step of steps.filter((candidate) => candidate.kind === "check")) {
    for (const run of await deps.gateway.listStepRuns(tenantId, step.id)) {
      if (
        run.result === "failed" &&
        run.error === null &&
        run.output !== null
      ) {
        latest = run;
      }
    }
  }
  return latest?.output ? (JSON.parse(latest.output) as CheckOutput) : null;
}

async function executeStep(input: {
  deps: EmployeeRunnerDependencies;
  tenantId: string;
  task: Task;
  pipeline: TaskPipeline;
  step: TaskStep;
  allSteps: TaskStep[];
  revision: RevisionRound | null;
  workspace: TaskWorkspace | null;
  baselineSnapshot: string | null;
  usages: RunnerUsage[];
}): Promise<StepExecution> {
  const {
    deps,
    tenantId,
    task,
    pipeline,
    step,
    allSteps,
    revision,
    workspace,
    baselineSnapshot,
    usages,
  } = input;
  if (step.kind === "work") {
    const earlier: string[] = [];
    for (const earlierStep of allSteps.filter(
      (candidate) =>
        candidate.kind === "work" && candidate.position < step.position,
    )) {
      const output = await latestPassedOutput(deps, tenantId, earlierStep);
      if (output !== null) {
        earlier.push(output);
      }
    }
    const rejected = await latestRejectedOutput(deps, tenantId, allSteps);
    const findings = rejected
      ? rejected.reviews.flatMap((review) =>
          review.findings.map(
            (finding) => `${review.reviewer}: ${finding.body}`,
          ),
        )
      : [];
    const operatorAnswers = (
      await deps.gateway.listOperatorConsultationMessages(tenantId, task.id)
    )
      .filter((message) => message.author === "operator")
      .map((message) => message.body);
    const prompt = [
      `title: ${task.title}`,
      `body: ${task.body}`,
      `step: ${step.instruction}`,
      ...(operatorAnswers.length > 0
        ? [`operator answers: ${JSON.stringify(operatorAnswers)}`]
        : []),
      ...(pipeline.kind === "support"
        ? [
            `sources: ${JSON.stringify(pipeline.sources)}`,
            "根拠は sources の内容だけを使い、外部には接続しないでください。sources に答えがある場合は、答えを consultReason null の sentences に書き、各文に根拠の sourceIds を付けてください。",
            "consultReason の使い分けです。sources に答えがない: sourceMissing。金銭、契約、個人情報の判断が要る: decisionNeeded。依頼が 2 通り以上に読め、読み方を readings に 2 つ以上書けた: ambiguousRequest。それ以外で答えられる: null。ambiguousRequest は readings が 2 つ以上あるときだけです。",
            'answer format: {"sentences": [{"text": string, "sourceIds": string[]}], "readings": string[], "consultReason": null | "sourceMissing" | "decisionNeeded" | "ambiguousRequest"}',
          ]
        : []),
      `earlier results: ${JSON.stringify(earlier)}`,
      `findings to fix: ${JSON.stringify(findings)}`,
      ...(revision
        ? [
            `revision requests: ${JSON.stringify(revision.requests.map(({ startLine, endLine, targetText, body }) => ({ startLine, endLine, targetText, body })))}`,
            "revision request line numbers refer to the previous version text above.",
            `previous version: ${revision.previousBody}`,
            "指定された各直しを必ず適用し、指定されていない他の行は一字一句そのまま残してください。previous version はお客様に届けた成果の全文です。作業工程では、作業場所のファイルを実際に直したうえで、previous version の全文を指定された行だけ変更した完成後の成果を、説明文を足さずにそのまま応答してください。",
          ]
        : []),
    ].join("\n");
    if (pipeline.kind === "support") {
      const { value: answer, text } = await completeReply({
        deps,
        tenantId,
        task,
        purpose: "work",
        prompt,
        schema: SUPPORT_ANSWER_REPLY_SCHEMA,
        workingDirectory: workspace?.directory ?? null,
        usages,
        parse: parseSupportAnswerReply,
        what: "回答",
      });
      if (answer.consultReason !== null) {
        return {
          kind: "consult",
          reason: answer.consultReason,
          body: `お客様の問い合わせに、資料だけでは答えられません: ${answer.consultReason}${readingsTextOf(answer.consultReason, answer.readings)}`,
          output: text,
          usages,
        };
      }
      return { kind: "passed", output: text, usages };
    }
    const text = await callAi(
      deps,
      tenantId,
      task,
      "work",
      prompt,
      workspace?.directory ?? null,
      usages,
    );
    return { kind: "passed", output: text, usages };
  }
  if (step.kind === "check") {
    const reviews: CheckedReview[] = [];
    const worked = await collectWorkOutputs(deps, tenantId, allSteps);
    if (pipeline.kind === "engineer") {
      if (!workspace) {
        throw new Error("検査の場所がありません");
      }
      const changed =
        baselineSnapshot === null ||
        (await snapshotOf(workspace)) !== baselineSnapshot;
      reviews.push({
        reviewer: "change-check",
        passed: changed,
        findings: changed
          ? []
          : [{ body: "作業でファイルが変更されていません", line: null }],
      });
      const command = await workspace.run(pipeline.checkCommand);
      reviews.push({
        reviewer: "check-command",
        passed: command.exitCode === 0,
        findings:
          command.exitCode === 0
            ? []
            : [{ body: command.output.slice(-2000), line: null }],
      });
      if (pipeline.mutation) {
        reviews.push(
          await mutationReviewOf(
            workspace,
            pipeline.checkCommand,
            pipeline.mutation,
          ),
        );
      }
      const { value: aiReview } = await completeReply({
        deps,
        tenantId,
        task,
        purpose: "review",
        prompt: [
          `title: ${task.title}`,
          `body: ${task.body}`,
          `work: ${JSON.stringify(worked)}`,
          `check command exit code: ${command.exitCode}`,
          `check output: ${command.output.slice(-2000)}`,
          ...(revision
            ? [
                `previous version (first version): ${revision.previousBody}`,
                `revision requests: ${JSON.stringify(revision.requests.map(({ startLine, endLine, targetText, body }) => ({ startLine, endLine, targetText, body })))}`,
                "revision request line numbers refer to the previous version text above.",
                "各直しが適用され、指定されていない行が一字一句変わっていない場合だけ合格にしてください。Fail when a request is not applied or unrequested lines change.",
              ]
            : []),
          'format: {"passed": boolean, "findings": [{"body": string, "line": number | null}]}',
        ].join("\n"),
        schema: REVIEW_REPLY_SCHEMA,
        workingDirectory: workspace.directory,
        usages,
        parse: parseReviewReply,
        what: "検査",
      });
      reviews.push({ reviewer: "ai-review", ...aiReview });
    } else {
      const answer = parseSupportAnswerReply(worked[worked.length - 1] ?? "{}");
      reviews.push(citationReviewOf(answer, pipeline.sources));
    }
    const workspaceArchive =
      workspace && deps.archiveWorkspaces === true
        ? await workspaceArchiveOf(workspace)
        : undefined;
    const output: CheckOutput = {
      passed: reviews.every((review) => review.passed),
      reviews,
      ...(workspace && deps.archiveWorkspaces === true
        ? { workspaceSnapshot: await snapshotOf(workspace) }
        : {}),
      ...(workspaceArchive !== undefined &&
      workspaceArchive.length <= WORKSPACE_ARCHIVE_MAX_CHARACTERS
        ? { workspaceArchive }
        : {}),
    };
    const serialized = serializedCheckOutputOf(output);
    return output.passed
      ? { kind: "passed", output: serialized, usages }
      : { kind: "rejected", output: serialized, usages };
  }
  const checkOutput = await lastPassedCheckOutput(deps, tenantId, allSteps);
  const works = await collectWorkOutputs(deps, tenantId, allSteps);
  const sources =
    pipeline.kind === "support"
      ? parseSupportAnswerReply(
          works[works.length - 1] ?? "{}",
        ).sentences.flatMap((sentence) => sentence.sourceIds)
      : [];
  const body =
    pipeline.kind === "support"
      ? parseSupportAnswerReply(works[works.length - 1] ?? "{}")
          .sentences.map((sentence) => sentence.text)
          .join("\n")
      : works.join("\n");
  const existing = (await deps.gateway.listResults(tenantId, task.id))
    .filter(
      (result) =>
        result.status === "draft" &&
        (result.round ?? 0) === (revision?.round ?? 0),
    )
    .sort((left, right) => right.version - left.version)[0];
  const result =
    existing ??
    (await deps.gateway.recordTaskResult({
      tenantId,
      taskId: task.id,
      body,
      sources: [...new Set(sources)],
    }));
  const recordedReviews = await deps.gateway.listTaskResultReviews(
    tenantId,
    result.id,
  );
  const recordedReviewers = new Set(
    recordedReviews.map(({ review }) => review.reviewer),
  );
  for (const review of checkOutput?.reviews ?? []) {
    if (recordedReviewers.has(review.reviewer)) continue;
    await deps.gateway.recordTaskResultReview({
      tenantId,
      taskResultId: result.id,
      reviewer: review.reviewer,
      passed: review.passed,
      findings: review.findings,
    });
    recordedReviewers.add(review.reviewer);
  }
  await deps.gateway.deliverTaskResult({
    tenantId,
    taskResultId: result.id,
    requiredReviewers: requiredReviewersOf(pipeline),
    revisionRequestIds: revision?.requests.map((request) => request.id) ?? [],
  });
  return { kind: "passed", output: result.id, usages };
}

async function collectWorkOutputs(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  allSteps: TaskStep[],
): Promise<string[]> {
  const outputs: string[] = [];
  for (const step of allSteps.filter(
    (candidate) => candidate.kind === "work",
  )) {
    const output = await latestPassedOutput(deps, tenantId, step);
    if (output !== null) {
      outputs.push(output);
    }
  }
  return outputs;
}

async function lastPassedCheckOutput(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  allSteps: TaskStep[],
): Promise<CheckOutput | null> {
  for (const step of [...allSteps]
    .filter((candidate) => candidate.kind === "check")
    .sort((left, right) => right.position - left.position)) {
    const output = await latestPassedOutput(deps, tenantId, step);
    if (output !== null) {
      return JSON.parse(output) as CheckOutput;
    }
  }
  return null;
}

async function previousWorkspaceSnapshot(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  steps: TaskStep[],
  currentRound: number,
): Promise<string | null> {
  const check = [...steps]
    .filter((step) => step.kind === "check" && (step.round ?? 0) < currentRound)
    .sort((left, right) => (right.round ?? 0) - (left.round ?? 0))[0];
  if (!check) return null;
  const output = await latestPassedOutput(deps, tenantId, check);
  if (!output) return null;
  try {
    const parsed = JSON.parse(output) as CheckOutput & {
      workspaceSnapshot?: string;
    };
    return parsed.workspaceSnapshot ?? null;
  } catch {
    return null;
  }
}

async function previousWorkspaceArchive(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  steps: TaskStep[],
  currentRound: number,
): Promise<string | null> {
  const check = [...steps]
    .filter((step) => step.kind === "check" && (step.round ?? 0) < currentRound)
    .sort((left, right) => (right.round ?? 0) - (left.round ?? 0))[0];
  if (!check) return null;
  const output = await latestPassedOutput(deps, tenantId, check);
  if (!output) return null;
  try {
    return (JSON.parse(output) as CheckOutput).workspaceArchive ?? null;
  } catch {
    return null;
  }
}

export const WORKSPACE_SNAPSHOT_COMMAND = [
  "sh",
  "-c",
  "find . -path ./node_modules -prune -o -type f -exec sha256sum {} + | sort",
] as const;

const WORKSPACE_ARCHIVE_COMMAND = [
  "sh",
  "-c",
  "tar --exclude=./node_modules -czf - . | base64 | tr -d '\\n'",
] as const;

async function snapshotOf(workspace: TaskWorkspace): Promise<string> {
  const snapshot = await workspace.run(WORKSPACE_SNAPSHOT_COMMAND);
  if (snapshot.exitCode !== 0) {
    throw new Error(
      `作業の場所の状態を取得できません: ${snapshot.output.slice(-500)}`,
    );
  }
  return snapshot.output;
}

async function workspaceArchiveOf(workspace: TaskWorkspace): Promise<string> {
  const archive = await workspace.run(WORKSPACE_ARCHIVE_COMMAND);
  if (archive.exitCode !== 0) {
    throw new Error(
      `作業の場所を保存できません: ${archive.output.slice(-500)}`,
    );
  }
  return archive.output;
}

function serializedCheckOutputOf(output: CheckOutput): string {
  const serialized = JSON.stringify(output);
  if (serialized.length <= WORKSPACE_ARCHIVE_MAX_CHARACTERS) {
    return serialized;
  }
  const withoutArchive: CheckOutput = {
    ...output,
    workspaceArchive: undefined,
  };
  const withoutArchiveSerialized = JSON.stringify(withoutArchive);
  if (withoutArchiveSerialized.length <= WORKSPACE_ARCHIVE_MAX_CHARACTERS) {
    return withoutArchiveSerialized;
  }
  return JSON.stringify({ passed: output.passed, reviews: output.reviews });
}

async function restoreWorkspaceArchive(
  workspace: TaskWorkspace,
  archive: string,
): Promise<void> {
  const archivePath = ".task-revision-archive.b64";
  const chunkSize = 64 * 1024;
  if (archive.length > 2_000_000) {
    throw new Error("作業の場所の保存データが上限を超えています");
  }
  let restored = await workspace.run(["sh", "-c", `: > ${archivePath}`]);
  for (
    let offset = 0;
    offset < archive.length && restored.exitCode === 0;
    offset += chunkSize
  ) {
    const chunk = archive.slice(offset, offset + chunkSize);
    restored = await workspace.run([
      "sh",
      "-c",
      `printf '%s' '${chunk}' >> ${archivePath}`,
    ]);
  }
  if (restored.exitCode === 0) {
    restored = await workspace.run([
      "sh",
      "-c",
      `base64 -d ${archivePath} | tar -xzf -; rm -f ${archivePath}`,
    ]);
  }
  if (restored.exitCode !== 0) {
    throw new Error(
      `作業の場所を復元できません: ${restored.output.slice(-500)}`,
    );
  }
}

async function mutationReviewOf(
  workspace: TaskWorkspace,
  checkCommand: readonly string[],
  mutation: MutationCheck,
): Promise<CheckedReview> {
  const path = join(workspace.directory, mutation.file);
  const original = readFileSync(path, "utf8");
  if (!original.includes(mutation.find)) {
    return {
      reviewer: "mutation-check",
      passed: false,
      findings: [
        {
          body: `差し替える箇所が見つかりません: ${mutation.file}`,
          line: null,
        },
      ],
    };
  }
  writeFileSync(path, original.replace(mutation.find, mutation.replace));
  try {
    const broken = await workspace.run(checkCommand);
    const caught = broken.exitCode !== 0;
    return {
      reviewer: "mutation-check",
      passed: caught,
      findings: caught
        ? []
        : [
            {
              body: "壊したコードで検査が通りました。検査が壊れを見つけられません",
              line: null,
            },
          ],
    };
  } finally {
    writeFileSync(path, original);
  }
}

function citationReviewOf(
  answer: SupportAnswer,
  sources: readonly { id: string }[],
): CheckedReview {
  const known = new Set(sources.map((source) => source.id));
  const findings: RunnerReviewInput["findings"] = [];
  if (answer.sentences.length === 0) {
    findings.push({ body: "答えの文がありません", line: null });
  }
  for (const sentence of answer.sentences) {
    if (sentence.sourceIds.length === 0) {
      findings.push({ body: `根拠がない文: ${sentence.text}`, line: null });
    }
    for (const sourceId of sentence.sourceIds) {
      if (!known.has(sourceId)) {
        findings.push({
          body: `登録されていない根拠: ${sourceId}`,
          line: null,
        });
      }
    }
  }
  return {
    reviewer: "citation-check",
    passed: findings.length === 0,
    findings,
  };
}

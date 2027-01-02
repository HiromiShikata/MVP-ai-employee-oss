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
};

export type EmployeeRunOutcome = { delivered: string[]; held: string[] };

type CheckedReview = {
  reviewer: string;
  passed: boolean;
  findings: RunnerReviewInput["findings"];
};
type CheckOutput = { passed: boolean; reviews: CheckedReview[] };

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
      outcome.delivered.push(claimed.task.id);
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

async function workOnTask(
  deps: EmployeeRunnerDependencies,
  tenantId: string,
  claimedTask: Task,
): Promise<"delivered" | "held"> {
  if (claimedTask.taskTypeId === null)
    throw new Error("仕事の種類がありません");
  const pipeline = pipelineOf(deps, claimedTask.taskTypeId);
  let pendingUsages: RunnerUsage[] = [];
  let steps = await deps.gateway.listSteps(tenantId, claimedTask.id);
  const resumed = steps.length > 0;
  if (steps.length === 0) {
    const planningUsages: RunnerUsage[] = [];
    let planned: { plan: PlanReply };
    try {
      planned = await planTask(deps, tenantId, claimedTask, planningUsages);
    } catch (error) {
      await raise(
        deps,
        tenantId,
        claimedTask.id,
        "repeatedStepFailure",
        `計画の応答が形の規則に合いませんでした: ${messageOf(error)}`,
        planningUsages,
      );
      return "held";
    }
    pendingUsages = planningUsages;
    const reason = operatorConsultationReasonOf({
      stepRunFailures: 0,
      checkFailures: 0,
      ambiguousRequest: planned.plan.ambiguous,
      decisionNeeded: planned.plan.decisionNeeded,
      elapsedMinutes: 0,
      estimatedMinutes: planned.plan.estimatedMinutes,
    });
    if (reason) {
      await raise(
        deps,
        tenantId,
        claimedTask.id,
        reason,
        `計画の段階で止めました: ${reason}${readingsTextOf(reason, planned.plan.readings)}`,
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
      estimatedMinutes: planned.plan.estimatedMinutes,
      steps: [
        ...planned.plan.workInstructions.map((instruction) => ({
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
        const durableWorkspaceSnapshot = await readWorkspaceSnapshot(workspace);
        if (durableWorkspaceSnapshot !== null) {
          await restoreWorkspaceSnapshot(workspace, durableWorkspaceSnapshot);
          baselineSnapshot = await workspace.readBaselineSnapshot();
          if (baselineSnapshot === null) {
            baselineSnapshot = await snapshotOf(workspace);
            await workspace.saveBaselineSnapshot(baselineSnapshot);
          }
        } else {
          baselineSnapshot = await snapshotOf(workspace);
          await workspace.saveBaselineSnapshot(baselineSnapshot);
        }
        steps = await deps.gateway.listSteps(tenantId, claimedTask.id);
        const checkStep = steps.find((step) => step.kind === "check");
        if (durableWorkspaceSnapshot === null && checkStep?.status !== "done") {
          await deps.gateway.reopenTaskSteps({
            tenantId,
            taskId: claimedTask.id,
            taskStepIds: steps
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
      const step = nextStepToRun(allSteps);
      if (!step) {
        await workspace?.remove();
        return "delivered";
      }
      const before = await consultReasonBeforeStep(
        deps,
        tenantId,
        current,
        step,
        allSteps,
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
          allSteps,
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
        if (pipeline.kind === "engineer" && workspace !== null) {
          await saveWorkspaceSnapshot(workspace);
        }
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
        if (pipeline.kind === "engineer" && workspace !== null) {
          await saveWorkspaceSnapshot(workspace);
        }
        await deps.gateway.reopenTaskSteps({
          tenantId,
          taskId: current.id,
          taskStepIds: allSteps
            .filter(
              (candidate) =>
                candidate.kind === "work" && candidate.status === "done",
            )
            .map((candidate) => candidate.id),
        });
        continue;
      }
      if (pipeline.kind === "engineer" && workspace !== null) {
        try {
          await saveWorkspaceSnapshot(workspace);
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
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
  const reply = await deps.models[modelName].complete({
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
    const output: CheckOutput = {
      passed: reviews.every((review) => review.passed),
      reviews,
    };
    const serialized = JSON.stringify(output);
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
  const result = await deps.gateway.recordTaskResult({
    tenantId,
    taskId: task.id,
    body: JSON.stringify({ works, check: checkOutput }),
    sources: [...new Set(sources)],
  });
  for (const review of checkOutput?.reviews ?? []) {
    await deps.gateway.recordTaskResultReview({
      tenantId,
      taskResultId: result.id,
      reviewer: review.reviewer,
      passed: review.passed,
      findings: review.findings,
    });
  }
  await deps.gateway.deliverTaskResult({
    tenantId,
    taskResultId: result.id,
    requiredReviewers: requiredReviewersOf(pipeline),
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
  for (const step of allSteps.filter(
    (candidate) => candidate.kind === "check",
  )) {
    const output = await latestPassedOutput(deps, tenantId, step);
    if (output !== null) {
      return JSON.parse(output) as CheckOutput;
    }
  }
  return null;
}

export const WORKSPACE_SNAPSHOT_COMMAND = [
  "sh",
  "-c",
  "find . -path ./node_modules -prune -o -type f -exec sha256sum {} + | sort",
] as const;

export const WORKSPACE_FILES_SNAPSHOT_COMMAND = [
  "node",
  "-e",
  "const fs=require('node:fs');const path=require('node:path');const root=process.cwd();const files=[];function visit(directory){for(const entry of fs.readdirSync(directory,{withFileTypes:true})){if(entry.name==='node_modules')continue;const full=path.join(directory,entry.name);if(entry.isDirectory())visit(full);else if(entry.isFile())files.push({path:path.relative(root,full),content:fs.readFileSync(full,'utf8')});}}visit(root);process.stdout.write(JSON.stringify({files}));",
] as const;

type WorkspaceSnapshot = { files: { path: string; content: string }[] };
type SnapshotWorkspace = TaskWorkspace & {
  readWorkspaceSnapshot?: () => Promise<string | null>;
  saveWorkspaceSnapshot?: (snapshot: string) => Promise<void>;
};

async function snapshotOf(workspace: TaskWorkspace): Promise<string> {
  const snapshot = await workspace.run(WORKSPACE_SNAPSHOT_COMMAND);
  if (snapshot.exitCode !== 0) {
    throw new Error(
      `作業の場所の状態を取得できません: ${snapshot.output.slice(-500)}`,
    );
  }
  return snapshot.output;
}

async function readWorkspaceSnapshot(
  workspace: TaskWorkspace,
): Promise<WorkspaceSnapshot | null> {
  const snapshot = await (
    workspace as SnapshotWorkspace
  ).readWorkspaceSnapshot?.();
  return snapshot === undefined || snapshot === null
    ? null
    : (JSON.parse(snapshot) as WorkspaceSnapshot);
}

async function saveWorkspaceSnapshot(workspace: TaskWorkspace): Promise<void> {
  const snapshotWorkspace = workspace as SnapshotWorkspace;
  if (!snapshotWorkspace.saveWorkspaceSnapshot) return;
  const snapshot = await workspace.run(WORKSPACE_FILES_SNAPSHOT_COMMAND);
  if (snapshot.exitCode !== 0) {
    throw new Error(
      `作業の場所のファイルを保存できません: ${snapshot.output.slice(-500)}`,
    );
  }
  await snapshotWorkspace.saveWorkspaceSnapshot(snapshot.output);
}

async function restoreWorkspaceSnapshot(
  workspace: TaskWorkspace,
  snapshot: WorkspaceSnapshot,
): Promise<void> {
  for (const file of snapshot.files) {
    await workspace.writeFile(file.path, file.content);
  }
}

async function mutationReviewOf(
  workspace: TaskWorkspace,
  checkCommand: readonly string[],
  mutation: MutationCheck,
): Promise<CheckedReview> {
  const original = await workspace.readFile(mutation.file);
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
  await workspace.writeFile(
    mutation.file,
    original.replace(mutation.find, mutation.replace),
  );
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
    await workspace.writeFile(mutation.file, original);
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

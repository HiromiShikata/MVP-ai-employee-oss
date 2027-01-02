import { DomainError } from "../entity/domainError";
import type { EmployeeAiModelName } from "../entity/employeeAiModel";
import type {
  OperatorConsultation,
  OperatorConsultationReason,
} from "../entity/operatorConsultation";
import type { Task } from "../entity/task";
import type { TaskResult } from "../entity/taskResult";
import type { TaskResultReview } from "../entity/taskResultReview";
import type { TaskResultReviewFinding } from "../entity/taskResultReviewFinding";
import {
  TASK_STEP_KINDS,
  type TaskStep,
  type TaskStepKind,
} from "../entity/taskStep";
import type { TaskStepRun } from "../entity/taskStepRun";
import type { TaskRunnerRepository } from "./adapter-interface/repository/taskRunnerRepository";
import { raiseBenefitDeficitNoticeIfReached } from "./benefitDeficitNoticeUseCase";
import type { TaskDependencies } from "./taskDependencies";
import { taskQueueScheduleRefresh } from "./taskQueueScheduleUseCase";

export type TaskRunnerDependencies = {
  repository: TaskRunnerRepository;
  tasks: Pick<
    TaskDependencies["tasks"],
    "openQueue" | "saveSchedules" | "taskTypeStandardMinutes"
  >;
  now: () => Date;
  newId: () => string;
  tenantBenefits: import("./adapter-interface/repository/tenantBenefitRepository").TenantBenefitRepository;
  operatorNoticeMailer: import("./adapter-interface/operatorNoticeMailer").OperatorNoticeMailer;
  operatorEmail: string | null;
};

export type ClaimedTask = { task: Task; steps: TaskStep[] };

export async function claimNextTask(
  deps: TaskRunnerDependencies,
  input: { tenantId: string; employeeId: string },
): Promise<ClaimedTask | null> {
  const employee = await deps.repository.findEmployee(
    input.tenantId,
    input.employeeId,
  );
  if (!employee) {
    throw new DomainError("not_found", "AI社員が見つかりません");
  }
  const working = await deps.repository.findWorkingTask(
    input.tenantId,
    input.employeeId,
  );
  if (working) {
    return {
      task: working,
      steps: await deps.repository.listSteps(input.tenantId, working.id),
    };
  }
  const next = (
    await deps.repository.listWaitingTasks(input.tenantId, input.employeeId)
  )[0];
  if (!next) {
    const delivered = await deps.repository.findDeliveredRevisionTask(
      input.tenantId,
      input.employeeId,
    );
    if (!delivered) return null;
    const requests = (
      await deps.repository.listRevisionRequests(input.tenantId, delivered.id)
    ).filter((request) => request.resolvedTaskResultId === null);
    const results = await deps.repository.listResults(
      input.tenantId,
      delivered.id,
    );
    const latestDelivered = results
      .filter((result) => result.status === "delivered")
      .sort((left, right) => right.version - left.version)[0];
    if (!latestDelivered || requests.length === 0) return null;
    const resumed: Task = {
      ...delivered,
      status: "working",
      heldReason: null,
    };
    await deps.repository.saveTask(resumed);
    return {
      task: resumed,
      steps: await deps.repository.listSteps(input.tenantId, delivered.id),
    };
  }
  const claimed: Task = {
    ...next,
    status: "working",
    heldReason: null,
    startedAt: next.startedAt ?? deps.now().toISOString(),
  };
  const taken = await deps.repository.claimWaitingTask(claimed);
  if (!taken) {
    return null;
  }
  return { task: claimed, steps: [] };
}

async function findWorkingTaskOrThrow(
  deps: TaskRunnerDependencies,
  tenantId: string,
  taskId: string,
): Promise<Task> {
  const task = await deps.repository.findTask(tenantId, taskId);
  if (!task) {
    throw new DomainError("not_found", "仕事が見つかりません");
  }
  if (task.status !== "working") {
    throw new DomainError("invalid", "作業中の仕事ではありません");
  }
  return task;
}

export async function planTaskSteps(
  deps: TaskRunnerDependencies,
  input: {
    tenantId: string;
    taskId: string;
    estimatedMinutes: number;
    steps: { kind: TaskStepKind; instruction: string }[];
  },
): Promise<TaskStep[]> {
  const task = await findWorkingTaskOrThrow(deps, input.tenantId, input.taskId);
  if (input.steps.length === 0) {
    throw new DomainError("invalid", "工程が 1 つもありません");
  }
  if (
    !Number.isInteger(input.estimatedMinutes) ||
    input.estimatedMinutes <= 0
  ) {
    throw new DomainError("invalid", "見込みの分数は 1 以上の整数です");
  }
  for (const step of input.steps) {
    if (!TASK_STEP_KINDS.includes(step.kind)) {
      throw new DomainError("invalid", "工程の種類が不正です");
    }
  }
  if ((await deps.repository.listSteps(input.tenantId, task.id)).length > 0) {
    throw new DomainError("conflict", "工程は作成済みです");
  }
  const steps: TaskStep[] = input.steps.map((step, index) => ({
    id: deps.newId(),
    tenantId: input.tenantId,
    taskId: task.id,
    position: index + 1,
    kind: step.kind,
    status: "waiting",
    instruction: step.instruction,
  }));
  await deps.repository.insertSteps(steps);
  const finishAt = new Date(
    deps.now().getTime() + input.estimatedMinutes * 60_000,
  );
  await deps.repository.saveTask({
    ...task,
    estimatedMinutes: input.estimatedMinutes,
    estimatedFinishAt: finishAt.toISOString(),
  });
  return steps;
}

export async function planTaskRevisionSteps(
  deps: TaskRunnerDependencies,
  input: {
    tenantId: string;
    taskId: string;
    estimatedMinutes: number;
    steps: { kind: TaskStepKind; instruction: string }[];
    revisionRequestIds: string[];
  },
): Promise<TaskStep[]> {
  const task = await findWorkingTaskOrThrow(deps, input.tenantId, input.taskId);
  if (
    input.steps.length === 0 ||
    !Number.isInteger(input.estimatedMinutes) ||
    input.estimatedMinutes <= 0
  ) {
    throw new DomainError("invalid", "直しの工程が不正です");
  }
  const existing = await deps.repository.listSteps(input.tenantId, task.id);
  const position = existing.reduce(
    (maximum, step) => Math.max(maximum, step.position),
    0,
  );
  const round =
    existing.reduce((maximum, step) => Math.max(maximum, step.round ?? 0), 0) +
    1;
  const steps = input.steps.map((step, index) => ({
    id: deps.newId(),
    tenantId: input.tenantId,
    taskId: task.id,
    position: position + index + 1,
    round,
    kind: step.kind,
    status: "waiting" as const,
    instruction: step.instruction,
  }));
  const finishAt = new Date(
    deps.now().getTime() + input.estimatedMinutes * 60_000,
  );
  await deps.repository.startTaskRevisionRound({
    tenantId: input.tenantId,
    taskId: task.id,
    steps,
    revisionRequestIds: input.revisionRequestIds,
    estimatedMinutes: input.estimatedMinutes,
    estimatedFinishAt: finishAt.toISOString(),
  });
  return steps;
}

export async function startTaskStepRun(
  deps: TaskRunnerDependencies,
  input: { tenantId: string; taskStepId: string },
): Promise<TaskStepRun> {
  const step = await deps.repository.findStep(input.tenantId, input.taskStepId);
  if (!step) {
    throw new DomainError("not_found", "工程が見つかりません");
  }
  if (step.status === "done") {
    throw new DomainError("conflict", "済んだ工程は行い直せません");
  }
  await findWorkingTaskOrThrow(deps, input.tenantId, step.taskId);
  const run: TaskStepRun = {
    id: deps.newId(),
    tenantId: input.tenantId,
    taskStepId: step.id,
    startedAt: deps.now().toISOString(),
    endedAt: null,
    result: null,
    output: null,
    error: null,
  };
  await deps.repository.insertStepRun(run);
  return run;
}

export async function finishTaskStepRun(
  deps: TaskRunnerDependencies,
  input: {
    tenantId: string;
    taskStepRunId: string;
    outcome: "passed" | "failed";
    result: string;
    error: string | null;
    usages: {
      model: EmployeeAiModelName;
      inputTokens: number;
      outputTokens: number;
      costYen: number;
    }[];
  },
): Promise<TaskStepRun> {
  const run = await deps.repository.findStepRun(
    input.tenantId,
    input.taskStepRunId,
  );
  if (!run) {
    throw new DomainError("not_found", "工程の実行が見つかりません");
  }
  if (run.endedAt !== null) {
    throw new DomainError("conflict", "工程の実行は終了済みです");
  }
  const finished: TaskStepRun = {
    ...run,
    endedAt: deps.now().toISOString(),
    result: input.outcome,
    output: input.result,
    error: input.error,
  };
  await deps.repository.saveStepRun(finished);
  for (const usage of input.usages) {
    await deps.repository.insertAiUsage({
      id: deps.newId(),
      tenantId: input.tenantId,
      taskStepRunId: run.id,
      model: usage.model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      costYen: usage.costYen,
    });
  }
  if (input.usages.length > 0) {
    await raiseBenefitDeficitNoticeIfReached(deps, {
      tenantId: input.tenantId,
    });
  }
  if (input.outcome === "passed") {
    const step = await deps.repository.findStep(input.tenantId, run.taskStepId);
    if (step) {
      await deps.repository.saveStep({ ...step, status: "done" });
    }
  }
  return finished;
}

export async function reopenTaskSteps(
  deps: TaskRunnerDependencies,
  input: { tenantId: string; taskId: string; taskStepIds: string[] },
): Promise<void> {
  for (const stepId of input.taskStepIds) {
    const step = await deps.repository.findStep(input.tenantId, stepId);
    if (!step || step.taskId !== input.taskId) {
      throw new DomainError("not_found", "工程が見つかりません");
    }
    await deps.repository.saveStep({ ...step, status: "waiting" });
  }
}

export async function taskStepFailureCount(
  deps: TaskRunnerDependencies,
  input: { tenantId: string; taskStepId: string },
): Promise<number> {
  const runs = await deps.repository.listStepRuns(
    input.tenantId,
    input.taskStepId,
  );
  return runs.filter((run) => run.result === "failed" && run.error !== null)
    .length;
}

export async function recordTaskResult(
  deps: TaskRunnerDependencies,
  input: {
    tenantId: string;
    taskId: string;
    body: string;
    sources: string[];
  },
): Promise<TaskResult> {
  const task = await deps.repository.findTask(input.tenantId, input.taskId);
  if (!task) {
    throw new DomainError("not_found", "仕事が見つかりません");
  }
  if (task.status !== "working" && task.status !== "delivered") {
    throw new DomainError("invalid", "この仕事には成果を書けません");
  }
  const existing = await deps.repository.listResults(input.tenantId, task.id);
  const steps = await deps.repository.listSteps(input.tenantId, task.id);
  const result: TaskResult = {
    id: deps.newId(),
    tenantId: input.tenantId,
    taskId: task.id,
    version:
      existing.reduce(
        (maximum, result) => Math.max(maximum, result.version),
        0,
      ) + 1,
    round: steps.reduce(
      (maximum, step) => Math.max(maximum, step.round ?? 0),
      0,
    ),
    body: input.body,
    status: "draft",
    createdAt: deps.now().toISOString(),
  };
  await deps.repository.saveResult(result);
  await deps.repository.insertResultSources(
    input.sources.map((source) => ({
      id: deps.newId(),
      tenantId: input.tenantId,
      taskResultId: result.id,
      source,
    })),
  );
  return result;
}

export async function recordTaskResultReview(
  deps: TaskRunnerDependencies,
  input: {
    tenantId: string;
    taskResultId: string;
    reviewer: string;
    passed: boolean;
    findings: { body: string; line: number | null }[];
  },
): Promise<TaskResultReview> {
  const result = await deps.repository.findResult(
    input.tenantId,
    input.taskResultId,
  );
  if (!result) {
    throw new DomainError("not_found", "成果が見つかりません");
  }
  if (!input.passed && input.findings.length === 0) {
    throw new DomainError("invalid", "不合格には指摘が 1 つ以上必要です");
  }
  const review: TaskResultReview = {
    id: deps.newId(),
    tenantId: input.tenantId,
    taskResultId: result.id,
    reviewer: input.reviewer,
    status: input.passed ? "passed" : "failed",
    createdAt: deps.now().toISOString(),
  };
  const findings: TaskResultReviewFinding[] = input.findings.map((finding) => ({
    id: deps.newId(),
    tenantId: input.tenantId,
    taskResultReviewId: review.id,
    body: finding.body,
    line: finding.line,
  }));
  await deps.repository.insertResultReview(review, findings);
  if (!input.passed && result.status !== "delivered") {
    await deps.repository.saveResult({ ...result, status: "failed" });
  }
  return review;
}

export async function deliverTaskResult(
  deps: TaskRunnerDependencies,
  input: {
    tenantId: string;
    taskResultId: string;
    requiredReviewers: string[];
    revisionRequestIds: string[];
  },
): Promise<TaskResult> {
  const result = await deps.repository.findResult(
    input.tenantId,
    input.taskResultId,
  );
  if (!result) {
    throw new DomainError("not_found", "成果が見つかりません");
  }
  const task = await deps.repository.findTask(input.tenantId, result.taskId);
  if (!task) throw new DomainError("not_found", "仕事が見つかりません");
  if (task.status === "delivered" && result.status === "delivered") {
    return result;
  }
  if (task.status !== "working") {
    throw new DomainError("invalid", "作業中の仕事ではありません");
  }
  const reviews = await deps.repository.listResultReviews(
    input.tenantId,
    result.id,
  );
  if (reviews.some((entry) => entry.review.status === "failed")) {
    throw new DomainError("invalid", "不合格の検査が残っています");
  }
  const passedReviewers = new Set(
    reviews.map((entry) => entry.review.reviewer),
  );
  const missing = input.requiredReviewers.filter(
    (reviewer) => !passedReviewers.has(reviewer),
  );
  if (missing.length > 0) {
    throw new DomainError(
      "invalid",
      `検査が済んでいません: ${missing.join(", ")}`,
    );
  }
  const delivered: TaskResult = { ...result, status: "delivered" };
  await deps.repository.deliverTaskResultAtomic({
    tenantId: input.tenantId,
    taskId: task.id,
    taskResultId: result.id,
    revisionRequestIds: input.revisionRequestIds,
  });
  return delivered;
}

export async function raiseOperatorConsultation(
  deps: TaskRunnerDependencies,
  input: {
    tenantId: string;
    taskId: string;
    reason: OperatorConsultationReason;
    body: string;
    usages?: {
      model: EmployeeAiModelName;
      inputTokens: number;
      outputTokens: number;
      costYen: number;
    }[];
  },
): Promise<OperatorConsultation> {
  const task = await findWorkingTaskOrThrow(deps, input.tenantId, input.taskId);
  const createdAt = deps.now().toISOString();
  for (const usage of input.usages ?? []) {
    await deps.repository.insertPlanningAiUsage({
      id: deps.newId(),
      tenantId: input.tenantId,
      taskId: task.id,
      model: usage.model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      costYen: usage.costYen,
      createdAt,
    });
  }
  if ((input.usages ?? []).length > 0) {
    await raiseBenefitDeficitNoticeIfReached(deps, {
      tenantId: input.tenantId,
    });
  }
  const consultation: OperatorConsultation = {
    id: deps.newId(),
    tenantId: input.tenantId,
    taskId: task.id,
    reason: input.reason,
    status: "open",
    createdAt,
  };
  await deps.repository.insertOperatorConsultation(consultation, {
    id: deps.newId(),
    tenantId: input.tenantId,
    operatorConsultationId: consultation.id,
    author: "employee",
    body: input.body,
    createdAt,
  });
  await deps.repository.saveTask({
    ...task,
    status: "held",
    heldReason: "operator_consultation",
  });
  await taskQueueScheduleRefresh(deps, {
    tenantId: task.tenantId,
    employeeId: task.employeeId,
  });
  return consultation;
}

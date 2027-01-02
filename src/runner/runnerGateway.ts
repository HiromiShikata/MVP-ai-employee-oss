import type {
  EmployeeAiModelName,
  OperatorSelectableAiModelName,
} from "@/domain/entity/employeeAiModel";
import type {
  OperatorConsultation,
  OperatorConsultationMessage,
  OperatorConsultationReason,
} from "@/domain/entity/operatorConsultation";
import type { Task } from "@/domain/entity/task";
import type { TaskResult } from "@/domain/entity/taskResult";
import type { TaskResultReview } from "@/domain/entity/taskResultReview";
import type { TaskStep, TaskStepKind } from "@/domain/entity/taskStep";
import type { TaskStepRun } from "@/domain/entity/taskStepRun";
import type {
  TaskRunnerAiUsageCost,
  TaskRunnerTenantBudget,
} from "@/domain/usecase/adapter-interface/repository/taskRunnerRepository";

export type RunnerClaimedTask = { task: Task; steps: TaskStep[] };

export type RunnerUsage = {
  model: EmployeeAiModelName;
  inputTokens: number;
  outputTokens: number;
  costYen: number;
};

export type RunnerReviewInput = {
  reviewer: string;
  passed: boolean;
  findings: { body: string; line: number | null }[];
};

export interface RunnerGateway {
  findEmployeeSelectedAiModel(
    tenantId: string,
    employeeId: string,
  ): Promise<OperatorSelectableAiModelName | null>;
  findEmployeeOccupationId(
    tenantId: string,
    employeeId: string,
  ): Promise<string | null>;
  claimNextTask(
    tenantId: string,
    employeeId: string,
  ): Promise<RunnerClaimedTask | null>;
  findTask(tenantId: string, taskId: string): Promise<Task | null>;
  setTaskType(input: {
    tenantId: string;
    taskId: string;
    taskTypeId: string;
  }): Promise<void>;
  planTaskSteps(input: {
    tenantId: string;
    taskId: string;
    estimatedMinutes: number;
    steps: { kind: TaskStepKind; instruction: string }[];
  }): Promise<TaskStep[]>;
  listSteps(tenantId: string, taskId: string): Promise<TaskStep[]>;
  startTaskStepRun(input: {
    tenantId: string;
    taskStepId: string;
  }): Promise<TaskStepRun>;
  finishTaskStepRun(input: {
    tenantId: string;
    taskStepRunId: string;
    outcome: "passed" | "failed";
    result: string;
    error: string | null;
    usages: RunnerUsage[];
  }): Promise<TaskStepRun>;
  reopenTaskSteps(input: {
    tenantId: string;
    taskId: string;
    taskStepIds: string[];
  }): Promise<void>;
  listStepRuns(tenantId: string, taskStepId: string): Promise<TaskStepRun[]>;
  recordTaskResult(input: {
    tenantId: string;
    taskId: string;
    body: string;
    sources: string[];
  }): Promise<TaskResult>;
  recordTaskResultReview(
    input: { tenantId: string; taskResultId: string } & RunnerReviewInput,
  ): Promise<TaskResultReview>;
  deliverTaskResult(input: {
    tenantId: string;
    taskResultId: string;
    requiredReviewers: string[];
  }): Promise<TaskResult>;
  raiseOperatorConsultation(input: {
    tenantId: string;
    taskId: string;
    reason: OperatorConsultationReason;
    body: string;
    usages: RunnerUsage[];
  }): Promise<OperatorConsultation>;
  answerOperatorConsultation(input: {
    tenantId: string;
    taskId: string;
    consultationId: string;
    body: string;
  }): Promise<OperatorConsultation>;
  listOperatorConsultationMessages(
    tenantId: string,
    taskId: string,
  ): Promise<OperatorConsultationMessage[]>;
  findTenantBudget(tenantId: string): Promise<TaskRunnerTenantBudget | null>;
  listAiUsageCosts(
    tenantId: string,
    fromIso: string,
    toIso: string,
  ): Promise<TaskRunnerAiUsageCost[]>;
}

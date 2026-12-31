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
import type {
  RunnerClaimedTask,
  RunnerGateway,
  RunnerReviewInput,
  RunnerRevisionRequest,
  RunnerUsage,
} from "./runnerGateway";

export type HttpRunnerGatewayConfig = {
  baseUrl: string;
  token: string;
  fetch?: (
    input: string | URL | Request,
    init?: RequestInit,
  ) => Promise<Response>;
};

export class HttpRunnerGateway implements RunnerGateway {
  private readonly fetchImpl: NonNullable<HttpRunnerGatewayConfig["fetch"]>;

  public constructor(private readonly config: HttpRunnerGatewayConfig) {
    this.fetchImpl = config.fetch ?? ((input, init) => fetch(input, init));
  }

  private async call<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
  ): Promise<T> {
    const response = await this.fetchImpl(`${this.config.baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.config.token}`,
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(
        `runner API ${method} ${path} が ${response.status} を返しました: ${text.slice(0, 500)}`,
      );
    }
    return (await response.json()) as T;
  }

  private tenantPath(tenantId: string): string {
    return `/runner/tenants/${encodeURIComponent(tenantId)}`;
  }

  public async findEmployeeSelectedAiModel(
    tenantId: string,
    employeeId: string,
  ): Promise<OperatorSelectableAiModelName | null> {
    const body = await this.call<{
      aiModel: OperatorSelectableAiModelName | null;
    }>(
      "GET",
      `${this.tenantPath(tenantId)}/employees/${encodeURIComponent(employeeId)}/ai-model`,
    );
    return body.aiModel;
  }

  public async claimNextTask(
    tenantId: string,
    employeeId: string,
  ): Promise<RunnerClaimedTask | null> {
    const body = await this.call<{ task: Task | null; steps: TaskStep[] }>(
      "POST",
      `${this.tenantPath(tenantId)}/employees/${encodeURIComponent(employeeId)}/claim`,
    );
    return body.task ? { task: body.task, steps: body.steps } : null;
  }

  public async findTask(
    tenantId: string,
    taskId: string,
  ): Promise<Task | null> {
    const body = await this.call<{ task: Task }>(
      "GET",
      `${this.tenantPath(tenantId)}/tasks/${encodeURIComponent(taskId)}`,
    );
    return body.task;
  }

  public async planTaskSteps(input: {
    tenantId: string;
    taskId: string;
    estimatedMinutes: number;
    steps: { kind: TaskStepKind; instruction: string }[];
  }): Promise<TaskStep[]> {
    const body = await this.call<{ steps: TaskStep[] }>(
      "POST",
      `${this.tenantPath(input.tenantId)}/tasks/${encodeURIComponent(input.taskId)}/steps`,
      { estimatedMinutes: input.estimatedMinutes, steps: input.steps },
    );
    return body.steps;
  }

  public async listSteps(
    tenantId: string,
    taskId: string,
  ): Promise<TaskStep[]> {
    const body = await this.call<{ steps: TaskStep[] }>(
      "GET",
      `${this.tenantPath(tenantId)}/tasks/${encodeURIComponent(taskId)}/steps`,
    );
    return body.steps;
  }

  public async listResults(
    tenantId: string,
    taskId: string,
  ): Promise<TaskResult[]> {
    const body = await this.call<{ results: TaskResult[] }>(
      "GET",
      `${this.tenantPath(tenantId)}/tasks/${encodeURIComponent(taskId)}/results`,
    );
    return body.results;
  }

  public async listRevisionRequests(
    tenantId: string,
    taskId: string,
  ): Promise<RunnerRevisionRequest[]> {
    const body = await this.call<{ requests: RunnerRevisionRequest[] }>(
      "GET",
      `${this.tenantPath(tenantId)}/tasks/${encodeURIComponent(taskId)}/revision-requests`,
    );
    return body.requests;
  }

  public async planTaskRevisionSteps(
    input: Parameters<RunnerGateway["planTaskRevisionSteps"]>[0],
  ): Promise<TaskStep[]> {
    const body = await this.call<{ steps: TaskStep[] }>(
      "POST",
      `${this.tenantPath(input.tenantId)}/tasks/${encodeURIComponent(input.taskId)}/revision-steps`,
      {
        estimatedMinutes: input.estimatedMinutes,
        steps: input.steps,
        revisionRequestIds: input.revisionRequestIds,
      },
    );
    return body.steps;
  }

  public async startTaskStepRun(input: {
    tenantId: string;
    taskStepId: string;
  }): Promise<TaskStepRun> {
    const body = await this.call<{ run: TaskStepRun }>(
      "POST",
      `${this.tenantPath(input.tenantId)}/steps/${encodeURIComponent(input.taskStepId)}/runs`,
    );
    return body.run;
  }

  public async finishTaskStepRun(input: {
    tenantId: string;
    taskStepRunId: string;
    outcome: "passed" | "failed";
    result: string;
    error: string | null;
    usages: RunnerUsage[];
  }): Promise<TaskStepRun> {
    const body = await this.call<{ run: TaskStepRun }>(
      "POST",
      `${this.tenantPath(input.tenantId)}/runs/${encodeURIComponent(input.taskStepRunId)}/finish`,
      {
        outcome: input.outcome,
        result: input.result,
        error: input.error,
        usages: input.usages,
      },
    );
    return body.run;
  }

  public async reopenTaskSteps(input: {
    tenantId: string;
    taskId: string;
    taskStepIds: string[];
  }): Promise<void> {
    await this.call<unknown>(
      "POST",
      `${this.tenantPath(input.tenantId)}/tasks/${encodeURIComponent(input.taskId)}/reopen`,
      { taskStepIds: input.taskStepIds },
    );
  }

  public async listStepRuns(
    tenantId: string,
    taskStepId: string,
  ): Promise<TaskStepRun[]> {
    const body = await this.call<{ runs: TaskStepRun[] }>(
      "GET",
      `${this.tenantPath(tenantId)}/steps/${encodeURIComponent(taskStepId)}/runs`,
    );
    return body.runs;
  }

  public async recordTaskResult(input: {
    tenantId: string;
    taskId: string;
    body: string;
    sources: string[];
  }): Promise<TaskResult> {
    const body = await this.call<{ result: TaskResult }>(
      "POST",
      `${this.tenantPath(input.tenantId)}/tasks/${encodeURIComponent(input.taskId)}/results`,
      { body: input.body, sources: input.sources },
    );
    return body.result;
  }

  public async recordTaskResultReview(
    input: { tenantId: string; taskResultId: string } & RunnerReviewInput,
  ): Promise<TaskResultReview> {
    const body = await this.call<{ review: TaskResultReview }>(
      "POST",
      `${this.tenantPath(input.tenantId)}/results/${encodeURIComponent(input.taskResultId)}/reviews`,
      {
        reviewer: input.reviewer,
        passed: input.passed,
        findings: input.findings,
      },
    );
    return body.review;
  }

  public async listTaskResultReviews(tenantId: string, taskResultId: string) {
    const body = await this.call<{
      reviews: {
        review: TaskResultReview;
        findings: RunnerReviewInput["findings"];
      }[];
    }>(
      "GET",
      `${this.tenantPath(tenantId)}/results/${encodeURIComponent(taskResultId)}/reviews`,
    );
    return body.reviews;
  }

  public async deliverTaskResult(input: {
    tenantId: string;
    taskResultId: string;
    requiredReviewers: string[];
    revisionRequestIds: string[];
  }): Promise<TaskResult> {
    const body = await this.call<{ result: TaskResult }>(
      "POST",
      `${this.tenantPath(input.tenantId)}/results/${encodeURIComponent(input.taskResultId)}/deliver`,
      {
        requiredReviewers: input.requiredReviewers,
        revisionRequestIds: input.revisionRequestIds,
      },
    );
    return body.result;
  }

  public async raiseOperatorConsultation(input: {
    tenantId: string;
    taskId: string;
    reason: OperatorConsultationReason;
    body: string;
    usages: RunnerUsage[];
  }): Promise<OperatorConsultation> {
    const body = await this.call<{ consultation: OperatorConsultation }>(
      "POST",
      `${this.tenantPath(input.tenantId)}/tasks/${encodeURIComponent(input.taskId)}/consultations`,
      { reason: input.reason, body: input.body, usages: input.usages },
    );
    return body.consultation;
  }

  public async answerOperatorConsultation(input: {
    tenantId: string;
    taskId: string;
    consultationId: string;
    body: string;
  }): Promise<OperatorConsultation> {
    const body = await this.call<{ consultation: OperatorConsultation }>(
      "POST",
      `${this.tenantPath(input.tenantId)}/tasks/${encodeURIComponent(input.taskId)}/operator-consultations/${encodeURIComponent(input.consultationId)}/answer`,
      { body: input.body },
    );
    return body.consultation;
  }

  public async listOperatorConsultationMessages(
    tenantId: string,
    taskId: string,
  ): Promise<OperatorConsultationMessage[]> {
    const body = await this.call<{ messages: OperatorConsultationMessage[] }>(
      "GET",
      `${this.tenantPath(tenantId)}/tasks/${encodeURIComponent(taskId)}/operator-consultation-messages`,
    );
    return body.messages;
  }

  public async findTenantBudget(
    tenantId: string,
  ): Promise<TaskRunnerTenantBudget | null> {
    const body = await this.call<{ budget: TaskRunnerTenantBudget | null }>(
      "GET",
      `${this.tenantPath(tenantId)}/budget`,
    );
    return body.budget;
  }

  public async listAiUsageCosts(
    tenantId: string,
    fromIso: string,
    toIso: string,
  ): Promise<TaskRunnerAiUsageCost[]> {
    const query = new URLSearchParams({ from: fromIso, to: toIso }).toString();
    const body = await this.call<{
      rows: {
        model: EmployeeAiModelName;
        costYen: number;
        startedAt: string;
      }[];
    }>("GET", `${this.tenantPath(tenantId)}/ai-usage-costs?${query}`);
    return body.rows;
  }
}

import {
  OperatorConsultationAnswerUseCase,
  RUNNER_OPERATOR_ACTOR,
} from "@/domain/usecase/operatorConsultationAnswerUseCase";
import type { TaskRunnerDependencies } from "@/domain/usecase/taskRunnerUseCase";
import {
  claimNextTask,
  deliverTaskResult,
  finishTaskStepRun,
  planTaskRevisionSteps,
  planTaskSteps,
  raiseOperatorConsultation,
  recordTaskResult,
  recordTaskResultReview,
  reopenTaskSteps,
  startTaskStepRun,
} from "@/domain/usecase/taskRunnerUseCase";
import type { RunnerGateway } from "./runnerGateway";

export class InProcessRunnerGateway implements RunnerGateway {
  public constructor(private readonly deps: TaskRunnerDependencies) {}

  public claimNextTask(tenantId: string, employeeId: string) {
    return claimNextTask(this.deps, { tenantId, employeeId });
  }

  public findEmployeeSelectedAiModel(tenantId: string, employeeId: string) {
    return this.deps.repository.findEmployeeSelectedAiModel(
      tenantId,
      employeeId,
    );
  }

  public async findTask(tenantId: string, taskId: string) {
    return this.deps.repository.findTask(tenantId, taskId);
  }

  public planTaskSteps(input: Parameters<RunnerGateway["planTaskSteps"]>[0]) {
    return planTaskSteps(this.deps, input);
  }

  public planTaskRevisionSteps(
    input: Parameters<RunnerGateway["planTaskRevisionSteps"]>[0],
  ) {
    return planTaskRevisionSteps(this.deps, input);
  }

  public listSteps(tenantId: string, taskId: string) {
    return this.deps.repository.listSteps(tenantId, taskId);
  }

  public listResults(tenantId: string, taskId: string) {
    return this.deps.repository.listResults(tenantId, taskId);
  }

  public listRevisionRequests(tenantId: string, taskId: string) {
    return this.deps.repository.listRevisionRequests(tenantId, taskId);
  }

  public startTaskStepRun(
    input: Parameters<RunnerGateway["startTaskStepRun"]>[0],
  ) {
    return startTaskStepRun(this.deps, input);
  }

  public finishTaskStepRun(
    input: Parameters<RunnerGateway["finishTaskStepRun"]>[0],
  ) {
    return finishTaskStepRun(this.deps, input);
  }

  public reopenTaskSteps(
    input: Parameters<RunnerGateway["reopenTaskSteps"]>[0],
  ) {
    return reopenTaskSteps(this.deps, input);
  }

  public listStepRuns(tenantId: string, taskStepId: string) {
    return this.deps.repository.listStepRuns(tenantId, taskStepId);
  }

  public recordTaskResult(
    input: Parameters<RunnerGateway["recordTaskResult"]>[0],
  ) {
    return recordTaskResult(this.deps, input);
  }

  public recordTaskResultReview(
    input: Parameters<RunnerGateway["recordTaskResultReview"]>[0],
  ) {
    return recordTaskResultReview(this.deps, input);
  }

  public async listTaskResultReviews(tenantId: string, taskResultId: string) {
    return this.deps.repository.listResultReviews(tenantId, taskResultId);
  }

  public deliverTaskResult(
    input: Parameters<RunnerGateway["deliverTaskResult"]>[0],
  ) {
    return deliverTaskResult(this.deps, input);
  }

  public raiseOperatorConsultation(
    input: Parameters<RunnerGateway["raiseOperatorConsultation"]>[0],
  ) {
    return raiseOperatorConsultation(this.deps, input);
  }

  public async answerOperatorConsultation(input: {
    tenantId: string;
    taskId: string;
    consultationId: string;
    body: string;
  }) {
    const answered = await new OperatorConsultationAnswerUseCase(
      this.deps,
    ).execute({
      actor: RUNNER_OPERATOR_ACTOR,
      operatorConsultationId: input.consultationId,
      body: input.body,
      decision: "proceed",
      customerQuestion: null,
    });
    return answered.consultation;
  }

  public listOperatorConsultationMessages(tenantId: string, taskId: string) {
    return this.deps.repository.listOperatorConsultationMessages(
      tenantId,
      taskId,
    );
  }

  public findTenantBudget(tenantId: string) {
    return this.deps.repository.findTenantBudget(tenantId);
  }

  public listAiUsageCosts(tenantId: string, fromIso: string, toIso: string) {
    return this.deps.repository.listAiUsageCosts(tenantId, fromIso, toIso);
  }
}

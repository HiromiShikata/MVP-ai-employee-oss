import type { CustomerConsultation } from "../../../entity/customerConsultation";
import type { CustomerConsultationOption } from "../../../entity/customerConsultationOption";
import type {
  EmployeeAiModelName,
  OperatorSelectableAiModelName,
} from "../../../entity/employeeAiModel";
import type {
  OperatorConsultation,
  OperatorConsultationMessage,
} from "../../../entity/operatorConsultation";
import type { OperatorNotice } from "../../../entity/operatorNotice";
import type { Task } from "../../../entity/task";
import type { TaskPlanningAiUsage } from "../../../entity/taskPlanningAiUsage";
import type { TaskResult } from "../../../entity/taskResult";
import type { TaskResultReview } from "../../../entity/taskResultReview";
import type { TaskResultReviewFinding } from "../../../entity/taskResultReviewFinding";
import type { TaskResultRevisionRequest } from "../../../entity/taskResultRevisionRequest";
import type { TaskResultSource } from "../../../entity/taskResultSource";
import type { TaskStep } from "../../../entity/taskStep";
import type { TaskStepRun } from "../../../entity/taskStepRun";
import type { TaskStepRunAiUsage } from "../../../entity/taskStepRunAiUsage";

export type TaskRunnerEmployee = {
  id: string;
  tenantId: string;
  organizationIds: string[];
  monthlySalaryYen: number | null;
};

export type TaskRunnerAiUsageCost = {
  model: EmployeeAiModelName;
  costYen: number;
  startedAt: string;
};

export type TaskRunnerTenantBudget = {
  tenantId: string;
  monthlyCapYen: number;
  benefitProgram: "none" | "venueHalfMonthly";
  startMonth: string | null;
  endMonth: string | null;
  benefitEmployeeId?: string | null;
};

export type TaskRunnerBenefitContract = {
  employeeId: string;
  monthlySalaryYen: number;
  startedAt: string;
  endedAt: string | null;
};

export type TaskRunnerBenefitInvoice = {
  employeeId: string;
  month: string;
  amountYen: number;
};

export type TaskRunnerBenefitTenantCost = {
  tenantId: string;
  startMonth: string;
  endMonth: string;
  benefitEmployeeId: string | null;
  contracts: TaskRunnerBenefitContract[];
  invoices: TaskRunnerBenefitInvoice[];
  costYen: number;
  elapsedMonths: number;
};

export type TaskRunnerContractedEmployee = {
  id: string;
  name: string;
};

export interface TaskRunnerRepository {
  findEmployeeSelectedAiModel(
    tenantId: string,
    employeeId: string,
  ): Promise<OperatorSelectableAiModelName | null>;
  findEmployee(
    tenantId: string,
    employeeId: string,
  ): Promise<TaskRunnerEmployee | null>;
  findWorkingTask(tenantId: string, employeeId: string): Promise<Task | null>;
  listWaitingTasks(tenantId: string, employeeId: string): Promise<Task[]>;
  findDeliveredRevisionTask(
    tenantId: string,
    employeeId: string,
  ): Promise<Task | null>;
  findTask(tenantId: string, taskId: string): Promise<Task | null>;
  saveTask(task: Task): Promise<void>;
  claimWaitingTask(task: Task): Promise<boolean>;
  listSteps(tenantId: string, taskId: string): Promise<TaskStep[]>;
  insertSteps(steps: TaskStep[]): Promise<void>;
  findStep(tenantId: string, stepId: string): Promise<TaskStep | null>;
  saveStep(step: TaskStep): Promise<void>;
  insertStepRun(run: TaskStepRun): Promise<void>;
  saveStepRun(run: TaskStepRun): Promise<void>;
  findStepRun(tenantId: string, runId: string): Promise<TaskStepRun | null>;
  listStepRuns(tenantId: string, stepId: string): Promise<TaskStepRun[]>;
  insertAiUsage(usage: TaskStepRunAiUsage): Promise<void>;
  insertPlanningAiUsage(usage: TaskPlanningAiUsage): Promise<void>;
  listAiUsageCosts(
    tenantId: string,
    fromIso: string,
    toIso: string,
  ): Promise<TaskRunnerAiUsageCost[]>;
  listResults(tenantId: string, taskId: string): Promise<TaskResult[]>;
  listRevisionRequests(
    tenantId: string,
    taskId: string,
  ): Promise<TaskResultRevisionRequest[]>;
  startTaskRevisionRound(input: {
    tenantId: string;
    taskId: string;
    steps: TaskStep[];
    revisionRequestIds: string[];
    estimatedMinutes: number;
    estimatedFinishAt: string;
  }): Promise<void>;
  deliverTaskResultAtomic(input: {
    tenantId: string;
    taskId: string;
    taskResultId: string;
    revisionRequestIds: string[];
  }): Promise<void>;
  findResult(tenantId: string, resultId: string): Promise<TaskResult | null>;
  saveResult(result: TaskResult): Promise<void>;
  insertResultSources(sources: TaskResultSource[]): Promise<void>;
  listResultSources(
    tenantId: string,
    resultId: string,
  ): Promise<TaskResultSource[]>;
  insertResultReview(
    review: TaskResultReview,
    findings: TaskResultReviewFinding[],
  ): Promise<void>;
  listResultReviews(
    tenantId: string,
    resultId: string,
  ): Promise<
    { review: TaskResultReview; findings: TaskResultReviewFinding[] }[]
  >;
  insertOperatorConsultation(
    consultation: OperatorConsultation,
    message: OperatorConsultationMessage,
  ): Promise<void>;
  findOperatorConsultation(
    consultationId: string,
  ): Promise<OperatorConsultation | null>;
  saveOperatorConsultation(consultation: OperatorConsultation): Promise<void>;
  insertOperatorConsultationMessage(
    message: OperatorConsultationMessage,
  ): Promise<void>;
  listOperatorConsultationMessages(
    tenantId: string,
    taskId: string,
  ): Promise<OperatorConsultationMessage[]>;
  insertCustomerConsultation(
    consultation: CustomerConsultation,
    options: CustomerConsultationOption[],
  ): Promise<void>;
  findTenantBudget(tenantId: string): Promise<TaskRunnerTenantBudget | null>;
  saveTenantBudget(budget: TaskRunnerTenantBudget): Promise<void>;
  listBenefitTenantCosts(now: Date): Promise<TaskRunnerBenefitTenantCost[]>;
  listContractedEmployees(
    tenantId: string,
  ): Promise<TaskRunnerContractedEmployee[]>;
  findOperatorNotice(
    kind: OperatorNotice["kind"],
  ): Promise<OperatorNotice | null>;
  insertOperatorNotice(notice: OperatorNotice): Promise<void>;
  tenantExists(tenantId: string): Promise<boolean>;
  saveTenantBenefit(
    budget: TaskRunnerTenantBudget,
    tenantLimit: number,
  ): Promise<boolean>;
  claimOperatorNoticeMail(
    kind: OperatorNotice["kind"],
    sentAt: string,
  ): Promise<boolean>;
  releaseOperatorNoticeMail(kind: OperatorNotice["kind"]): Promise<void>;
}

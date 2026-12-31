import type { CustomerConsultation } from "../entity/customerConsultation";
import type { CustomerConsultationOption } from "../entity/customerConsultationOption";
import { DomainError } from "../entity/domainError";
import type { OperatorSelectableAiModelName } from "../entity/employeeAiModel";
import type {
  OperatorConsultation,
  OperatorConsultationMessage,
} from "../entity/operatorConsultation";
import type { OperatorNotice } from "../entity/operatorNotice";
import type { Task, TaskSchedule } from "../entity/task";
import type { TaskPlanningAiUsage } from "../entity/taskPlanningAiUsage";
import type { TaskResult } from "../entity/taskResult";
import type { TaskResultReview } from "../entity/taskResultReview";
import type { TaskResultReviewFinding } from "../entity/taskResultReviewFinding";
import type { TaskResultRevisionRequest } from "../entity/taskResultRevisionRequest";
import type { TaskResultSource } from "../entity/taskResultSource";
import type { TaskStep } from "../entity/taskStep";
import type { TaskStepRun } from "../entity/taskStepRun";
import type { TaskStepRunAiUsage } from "../entity/taskStepRunAiUsage";
import {
  elapsedBenefitMonths,
  jstMonthsRangeIso,
} from "../entity/tenantAiBudget";
import type {
  TaskRunnerAiUsageCost,
  TaskRunnerBenefitInvoice,
  TaskRunnerBenefitTenantCost,
  TaskRunnerContractedEmployee,
  TaskRunnerEmployee,
  TaskRunnerRepository,
  TaskRunnerTenantBudget,
} from "./adapter-interface/repository/taskRunnerRepository";

export class TestTaskRunnerClock {
  public constructor(public current: Date) {}
  public now = (): Date => new Date(this.current.getTime());
  public advanceMinutes(minutes: number): void {
    this.current = new Date(this.current.getTime() + minutes * 60_000);
  }
}

export class InMemoryTaskRunnerRepository implements TaskRunnerRepository {
  public readonly employees = new Map<string, TaskRunnerEmployee>();
  public readonly contractStartedAt = new Map<string, string>();
  public readonly tasks = new Map<string, Task>();
  public readonly steps = new Map<string, TaskStep>();
  public readonly stepRuns = new Map<string, TaskStepRun>();
  public readonly aiUsages: TaskStepRunAiUsage[] = [];
  public readonly planningAiUsages: TaskPlanningAiUsage[] = [];
  public readonly results = new Map<string, TaskResult>();
  public readonly revisionRequests: TaskResultRevisionRequest[] = [];
  public readonly resultSources: TaskResultSource[] = [];
  public readonly reviews: {
    review: TaskResultReview;
    findings: TaskResultReviewFinding[];
  }[] = [];
  public readonly consultations: OperatorConsultation[] = [];
  public readonly consultationMessages: OperatorConsultationMessage[] = [];
  public readonly customerConsultations: CustomerConsultation[] = [];
  public readonly customerConsultationOptions: CustomerConsultationOption[] =
    [];
  public readonly budgets = new Map<string, TaskRunnerTenantBudget>();
  public readonly benefitInvoices: (TaskRunnerBenefitInvoice & {
    tenantId: string;
  })[] = [];
  public readonly tenants = new Set<string>();
  private readonly claimedOperatorNoticeMails = new Set<
    OperatorNotice["kind"]
  >();
  public readonly operatorNotices: OperatorNotice[] = [];

  public async findEmployeeSelectedAiModel(
    _tenantId: string,
    _employeeId: string,
  ): Promise<OperatorSelectableAiModelName | null> {
    return null;
  }

  public async findEmployee(
    tenantId: string,
    employeeId: string,
  ): Promise<TaskRunnerEmployee | null> {
    const employee = this.employees.get(employeeId);
    return employee && employee.tenantId === tenantId
      ? structuredClone(employee)
      : null;
  }

  public async findWorkingTask(
    tenantId: string,
    employeeId: string,
  ): Promise<Task | null> {
    const working = [...this.tasks.values()].find(
      (task) =>
        task.tenantId === tenantId &&
        task.employeeId === employeeId &&
        task.status === "working",
    );
    return working ? structuredClone(working) : null;
  }

  public async listWaitingTasks(
    tenantId: string,
    employeeId: string,
  ): Promise<Task[]> {
    return [...this.tasks.values()]
      .filter(
        (task) =>
          task.tenantId === tenantId &&
          task.employeeId === employeeId &&
          task.status === "waiting",
      )
      .sort((left, right) => left.position - right.position)
      .map((task) => structuredClone(task));
  }

  public async findDeliveredRevisionTask(
    tenantId: string,
    employeeId: string,
  ): Promise<Task | null> {
    const delivered = [...this.tasks.values()].find(
      (task) =>
        task.tenantId === tenantId &&
        task.employeeId === employeeId &&
        task.status === "delivered" &&
        this.revisionRequests.some(
          (request) =>
            request.tenantId === tenantId &&
            request.resolvedTaskResultId === null,
        ),
    );
    return delivered ? structuredClone(delivered) : null;
  }

  public async findTask(
    tenantId: string,
    taskId: string,
  ): Promise<Task | null> {
    const task = this.tasks.get(taskId);
    return task && task.tenantId === tenantId ? structuredClone(task) : null;
  }

  public async claimWaitingTask(task: Task): Promise<boolean> {
    const current = this.tasks.get(task.id);
    if (
      !current ||
      current.tenantId !== task.tenantId ||
      current.status !== "waiting"
    ) {
      return false;
    }
    const otherWorking = [...this.tasks.values()].some(
      (other) =>
        other.employeeId === task.employeeId && other.status === "working",
    );
    if (otherWorking) {
      return false;
    }
    this.tasks.set(task.id, structuredClone(task));
    return true;
  }

  public async saveTask(task: Task): Promise<void> {
    if (task.status === "working") {
      const conflict = [...this.tasks.values()].some(
        (other) =>
          other.id !== task.id &&
          other.employeeId === task.employeeId &&
          other.status === "working",
      );
      if (conflict) {
        throw new DomainError(
          "conflict",
          "AI社員は作業中の仕事を 1 つしか持てません",
        );
      }
    }
    this.tasks.set(task.id, structuredClone(task));
  }

  public async openQueue(
    tenantId: string,
    employeeId: string,
  ): Promise<(Task & TaskSchedule)[]> {
    return [...this.tasks.values()]
      .filter(
        (task) =>
          task.tenantId === tenantId &&
          task.employeeId === employeeId &&
          ["waiting", "working", "held"].includes(task.status),
      )
      .sort((left, right) => left.position - right.position)
      .map((task) => ({
        ...structuredClone(task),
        estimatedMinutes: task.estimatedMinutes ?? null,
        estimatedFinishAt: task.estimatedFinishAt ?? null,
        startedAt: task.startedAt ?? null,
      }));
  }

  public async saveSchedules(
    tenantId: string,
    schedules: Array<{
      taskId: string;
      estimatedMinutes: number | null;
      estimatedFinishAt: string | null;
    }>,
  ): Promise<void> {
    for (const schedule of schedules) {
      const task = this.tasks.get(schedule.taskId);
      if (task?.tenantId === tenantId) {
        this.tasks.set(task.id, structuredClone({ ...task, ...schedule }));
      }
    }
  }

  public async taskTypeStandardMinutes(
    _taskTypeId: string,
  ): Promise<number | null> {
    return null;
  }

  public async listSteps(
    tenantId: string,
    taskId: string,
  ): Promise<TaskStep[]> {
    return [...this.steps.values()]
      .filter((step) => step.tenantId === tenantId && step.taskId === taskId)
      .sort((left, right) => left.position - right.position)
      .map((step) => structuredClone(step));
  }

  public async insertSteps(steps: TaskStep[]): Promise<void> {
    for (const step of steps) {
      this.steps.set(step.id, structuredClone(step));
    }
  }

  public async findStep(
    tenantId: string,
    stepId: string,
  ): Promise<TaskStep | null> {
    const step = this.steps.get(stepId);
    return step && step.tenantId === tenantId ? structuredClone(step) : null;
  }

  public async saveStep(step: TaskStep): Promise<void> {
    this.steps.set(step.id, structuredClone(step));
  }

  public async insertStepRun(run: TaskStepRun): Promise<void> {
    this.stepRuns.set(run.id, structuredClone(run));
  }

  public async saveStepRun(run: TaskStepRun): Promise<void> {
    this.stepRuns.set(run.id, structuredClone(run));
  }

  public async findStepRun(
    tenantId: string,
    runId: string,
  ): Promise<TaskStepRun | null> {
    const run = this.stepRuns.get(runId);
    return run && run.tenantId === tenantId ? structuredClone(run) : null;
  }

  public async listStepRuns(
    tenantId: string,
    stepId: string,
  ): Promise<TaskStepRun[]> {
    return [...this.stepRuns.values()]
      .filter((run) => run.tenantId === tenantId && run.taskStepId === stepId)
      .map((run) => structuredClone(run));
  }

  public async insertAiUsage(usage: TaskStepRunAiUsage): Promise<void> {
    this.aiUsages.push(structuredClone(usage));
  }

  public async insertPlanningAiUsage(
    usage: TaskPlanningAiUsage,
  ): Promise<void> {
    this.planningAiUsages.push(structuredClone(usage));
  }

  public async listAiUsageCosts(
    tenantId: string,
    fromIso: string,
    toIso: string,
  ): Promise<TaskRunnerAiUsageCost[]> {
    const rows: TaskRunnerAiUsageCost[] = [];
    for (const usage of this.planningAiUsages) {
      if (
        usage.tenantId !== tenantId ||
        usage.createdAt < fromIso ||
        usage.createdAt >= toIso
      ) {
        continue;
      }
      rows.push({
        model: usage.model,
        costYen: usage.costYen,
        startedAt: usage.createdAt,
      });
    }
    for (const usage of this.aiUsages) {
      const run = this.stepRuns.get(usage.taskStepRunId);
      if (
        !run ||
        usage.tenantId !== tenantId ||
        run.startedAt < fromIso ||
        run.startedAt >= toIso
      ) {
        continue;
      }
      rows.push({
        model: usage.model,
        costYen: usage.costYen,
        startedAt: run.startedAt,
      });
    }
    return rows;
  }

  public async listResults(
    tenantId: string,
    taskId: string,
  ): Promise<TaskResult[]> {
    const results = [...this.results.values()]
      .filter(
        (result) => result.tenantId === tenantId && result.taskId === taskId,
      )
      .map((result) => structuredClone(result));
    return results;
  }

  public async listRevisionRequests(tenantId: string, taskId: string) {
    const resultIds = new Set(
      [...this.results.values()]
        .filter(
          (result) => result.tenantId === tenantId && result.taskId === taskId,
        )
        .map((result) => result.id),
    );
    return this.revisionRequests
      .filter(
        (request) =>
          request.tenantId === tenantId &&
          (resultIds.has(request.taskResultId) ||
            request.resolvedTaskResultId === null),
      )
      .map((request) => structuredClone(request));
  }

  public async startTaskRevisionRound(input: {
    tenantId: string;
    taskId: string;
    steps: TaskStep[];
    revisionRequestIds?: string[];
    estimatedMinutes: number;
    estimatedFinishAt: string;
  }): Promise<void> {
    for (const step of input.steps) {
      this.steps.set(step.id, structuredClone(step));
    }
    const round = input.steps[0]?.round ?? 0;
    for (const request of this.revisionRequests) {
      if (
        request.tenantId === input.tenantId &&
        (input.revisionRequestIds ?? []).includes(request.id) &&
        request.resolvedTaskResultId === null
      ) {
        request.round = round;
      }
    }
    const task = this.tasks.get(input.taskId);
    if (task) {
      this.tasks.set(input.taskId, {
        ...task,
        estimatedMinutes: input.estimatedMinutes,
        estimatedFinishAt: input.estimatedFinishAt,
      });
    }
  }

  public async deliverTaskResultAtomic(input: {
    tenantId: string;
    taskId: string;
    taskResultId: string;
    revisionRequestIds: string[];
  }): Promise<void> {
    const result = this.results.get(input.taskResultId);
    const task = this.tasks.get(input.taskId);
    if (
      !result ||
      !task ||
      result.tenantId !== input.tenantId ||
      !["working", "delivered"].includes(task.status)
    )
      return;
    this.results.set(result.id, { ...result, status: "delivered" });
    for (const request of this.revisionRequests) {
      if (
        request.tenantId === input.tenantId &&
        input.revisionRequestIds.includes(request.id) &&
        request.resolvedTaskResultId === null
      ) {
        request.resolvedTaskResultId = input.taskResultId;
      }
    }
    const deliveredRound = result.round ?? 0;
    for (const step of this.steps.values()) {
      if (
        step.tenantId === input.tenantId &&
        step.taskId === input.taskId &&
        step.round === deliveredRound &&
        step.kind === "deliver"
      ) {
        this.steps.set(step.id, { ...step, status: "done" });
        for (const run of this.stepRuns.values()) {
          if (
            run.tenantId === input.tenantId &&
            run.taskStepId === step.id &&
            run.endedAt === null
          ) {
            this.stepRuns.set(run.id, {
              ...run,
              endedAt: new Date().toISOString(),
              result: "passed",
              output: run.output ?? "",
              error: null,
            });
          }
        }
      }
    }
    const unresolved = this.revisionRequests.some(
      (request) =>
        request.tenantId === input.tenantId &&
        request.resolvedTaskResultId === null,
    );
    this.tasks.set(input.taskId, {
      ...task,
      status: unresolved ? "waiting" : "delivered",
      heldReason: null,
    });
  }

  public async findResult(
    tenantId: string,
    resultId: string,
  ): Promise<TaskResult | null> {
    const result = this.results.get(resultId);
    return result && result.tenantId === tenantId
      ? structuredClone(result)
      : null;
  }

  public async saveResult(result: TaskResult): Promise<void> {
    this.results.set(result.id, structuredClone(result));
  }

  public async insertResultSources(sources: TaskResultSource[]): Promise<void> {
    this.resultSources.push(...structuredClone(sources));
  }

  public async listResultSources(
    tenantId: string,
    resultId: string,
  ): Promise<TaskResultSource[]> {
    return this.resultSources
      .filter(
        (source) =>
          source.tenantId === tenantId && source.taskResultId === resultId,
      )
      .map((source) => structuredClone(source));
  }

  public async insertResultReview(
    review: TaskResultReview,
    findings: TaskResultReviewFinding[],
  ): Promise<void> {
    this.reviews.push(structuredClone({ review, findings }));
  }

  public async listResultReviews(
    tenantId: string,
    resultId: string,
  ): Promise<
    { review: TaskResultReview; findings: TaskResultReviewFinding[] }[]
  > {
    return this.reviews
      .filter(
        (entry) =>
          entry.review.tenantId === tenantId &&
          entry.review.taskResultId === resultId,
      )
      .map((entry) => structuredClone(entry));
  }

  public async insertOperatorConsultation(
    consultation: OperatorConsultation,
    message: OperatorConsultationMessage,
  ): Promise<void> {
    this.consultations.push(structuredClone(consultation));
    this.consultationMessages.push(structuredClone(message));
  }

  public async findOperatorConsultation(
    consultationId: string,
  ): Promise<OperatorConsultation | null> {
    const found = this.consultations.find(
      (consultation) => consultation.id === consultationId,
    );
    return found ? structuredClone(found) : null;
  }

  public async saveOperatorConsultation(
    consultation: OperatorConsultation,
  ): Promise<void> {
    const index = this.consultations.findIndex(
      (current) => current.id === consultation.id,
    );
    if (index === -1) {
      throw new DomainError("not_found", "運営への相談が見つかりません");
    }
    this.consultations[index] = structuredClone(consultation);
  }

  public async insertOperatorConsultationMessage(
    message: OperatorConsultationMessage,
  ): Promise<void> {
    this.consultationMessages.push(structuredClone(message));
  }

  public async listOperatorConsultationMessages(
    tenantId: string,
    taskId: string,
  ): Promise<OperatorConsultationMessage[]> {
    const consultationIds = new Set(
      this.consultations
        .filter(
          (consultation) =>
            consultation.tenantId === tenantId &&
            consultation.taskId === taskId,
        )
        .map((consultation) => consultation.id),
    );
    return this.consultationMessages
      .filter(
        (message) =>
          message.tenantId === tenantId &&
          consultationIds.has(message.operatorConsultationId),
      )
      .map((message) => structuredClone(message));
  }

  public async insertCustomerConsultation(
    consultation: CustomerConsultation,
    options: CustomerConsultationOption[],
  ): Promise<void> {
    this.customerConsultations.push(structuredClone(consultation));
    this.customerConsultationOptions.push(...structuredClone(options));
  }

  public async tenantExists(tenantId: string): Promise<boolean> {
    return (
      this.tenants.has(tenantId) ||
      [...this.employees.values()].some(
        (employee) => employee.tenantId === tenantId,
      )
    );
  }

  public async findTenantBudget(
    tenantId: string,
  ): Promise<TaskRunnerTenantBudget | null> {
    return this.budgets.get(tenantId) ?? null;
  }

  public async saveTenantBudget(budget: TaskRunnerTenantBudget): Promise<void> {
    this.budgets.set(budget.tenantId, structuredClone(budget));
  }

  public async saveTenantBenefit(
    budget: TaskRunnerTenantBudget,
    tenantLimit: number,
  ): Promise<boolean> {
    const existing = this.budgets.get(budget.tenantId);
    const count = [...this.budgets.values()].filter(
      (current) =>
        current.benefitProgram === "venueHalfMonthly" &&
        current.tenantId !== budget.tenantId,
    ).length;
    if (!existing && count >= tenantLimit) return false;
    this.budgets.set(budget.tenantId, structuredClone(budget));
    return true;
  }

  public async listBenefitTenantCosts(
    now: Date,
  ): Promise<TaskRunnerBenefitTenantCost[]> {
    const benefitTenants = [...this.budgets.values()].filter(
      (budget) =>
        budget.benefitProgram === "venueHalfMonthly" &&
        budget.startMonth &&
        budget.endMonth,
    );
    return Promise.all(
      benefitTenants.map(async (budget) => {
        const elapsedMonths = elapsedBenefitMonths(
          budget.startMonth as string,
          now,
        );
        const range = jstMonthsRangeIso(now, elapsedMonths);
        const usageRows = await this.listAiUsageCosts(
          budget.tenantId,
          range.fromIso,
          range.toIso,
        );
        const contracts = [...this.employees.values()]
          .filter((candidate) => candidate.tenantId === budget.tenantId)
          .map((employee) => ({
            employeeId: employee.id,
            monthlySalaryYen: employee.monthlySalaryYen ?? 0,
            startedAt:
              this.contractStartedAt.get(employee.id) ??
              "2000-01-01T00:00:00.000Z",
            endedAt: null,
          }));
        return {
          tenantId: budget.tenantId,
          startMonth: budget.startMonth as string,
          endMonth: budget.endMonth as string,
          benefitEmployeeId: budget.benefitEmployeeId ?? null,
          contracts,
          invoices: this.benefitInvoices
            .filter((invoice) => invoice.tenantId === budget.tenantId)
            .map(({ employeeId, month, amountYen }) => ({
              employeeId,
              month,
              amountYen,
            })),
          costYen: usageRows.reduce((total, row) => total + row.costYen, 0),
          elapsedMonths,
        };
      }),
    );
  }

  public async listContractedEmployees(
    tenantId: string,
  ): Promise<TaskRunnerContractedEmployee[]> {
    return [...this.employees.values()]
      .filter((employee) => employee.tenantId === tenantId)
      .map((employee) => ({ id: employee.id, name: employee.id }));
  }

  public async claimOperatorNoticeMail(
    kind: OperatorNotice["kind"],
    _sentAt: string,
  ): Promise<boolean> {
    if (this.claimedOperatorNoticeMails.has(kind)) return false;
    this.claimedOperatorNoticeMails.add(kind);
    return true;
  }

  public async releaseOperatorNoticeMail(
    kind: OperatorNotice["kind"],
  ): Promise<void> {
    this.claimedOperatorNoticeMails.delete(kind);
  }

  public async findOperatorNotice(
    kind: OperatorNotice["kind"],
  ): Promise<OperatorNotice | null> {
    const found = this.operatorNotices.find((notice) => notice.kind === kind);
    return found ? structuredClone(found) : null;
  }

  public async insertOperatorNotice(notice: OperatorNotice): Promise<void> {
    if (this.operatorNotices.some((current) => current.kind === notice.kind)) {
      return;
    }
    this.operatorNotices.push(structuredClone(notice));
  }
}

export function seedTaskRunnerWorld(
  repository: InMemoryTaskRunnerRepository,
  input: { tenantId: string; employeeId: string; taskIds: string[] },
): void {
  repository.employees.set(input.employeeId, {
    id: input.employeeId,
    tenantId: input.tenantId,
    organizationIds: ["org-1"],
    monthlySalaryYen: 140000,
  });
  input.taskIds.forEach((taskId, index) => {
    repository.tasks.set(taskId, {
      id: taskId,
      tenantId: input.tenantId,
      employeeId: input.employeeId,
      organizationId: "org-1",
      taskTypeId: "task-type-engineer",
      title: `task ${taskId}`,
      body: `body of ${taskId}`,
      status: "waiting",
      heldReason: null,
      operatorGuided: false,
      position: index + 1,
      estimatedMinutes: null,
      estimatedFinishAt: null,
      startedAt: null,
      createdAt: "2027-01-01T00:00:00.000Z",
    });
  });
}

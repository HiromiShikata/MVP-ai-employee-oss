import type { CustomerConsultation } from "../../../domain/entity/customerConsultation";
import type { CustomerConsultationOption } from "../../../domain/entity/customerConsultationOption";
import { DomainError } from "../../../domain/entity/domainError";
import type {
  EmployeeAiModelName,
  OperatorSelectableAiModelName,
} from "../../../domain/entity/employeeAiModel";
import { employeeContractMonth } from "../../../domain/entity/employeeContract";
import type {
  OperatorConsultation,
  OperatorConsultationMessage,
} from "../../../domain/entity/operatorConsultation";
import type { OperatorNotice } from "../../../domain/entity/operatorNotice";
import type {
  Task,
  TaskHeldReason,
  TaskStatus,
} from "../../../domain/entity/task";
import type { TaskPlanningAiUsage } from "../../../domain/entity/taskPlanningAiUsage";
import type {
  TaskResult,
  TaskResultStatus,
} from "../../../domain/entity/taskResult";
import type { TaskResultReview } from "../../../domain/entity/taskResultReview";
import type { TaskResultReviewFinding } from "../../../domain/entity/taskResultReviewFinding";
import type { TaskResultRevisionRequest } from "../../../domain/entity/taskResultRevisionRequest";
import type { TaskResultSource } from "../../../domain/entity/taskResultSource";
import type { TaskStep, TaskStepKind } from "../../../domain/entity/taskStep";
import type { TaskStepRun } from "../../../domain/entity/taskStepRun";
import type { TaskStepRunAiUsage } from "../../../domain/entity/taskStepRunAiUsage";
import { elapsedBenefitMonths } from "../../../domain/entity/tenantAiBudget";
import type {
  OperatorConsultationReplyRepository,
  PendingOperatorConsultation,
} from "../../../domain/usecase/adapter-interface/repository/operatorConsultationReplyRepository";
import type {
  TaskRunnerAiUsageCost,
  TaskRunnerBenefitContract,
  TaskRunnerBenefitInvoice,
  TaskRunnerBenefitTenantCost,
  TaskRunnerContractedEmployee,
  TaskRunnerEmployee,
  TaskRunnerRepository,
  TaskRunnerTenantBudget,
} from "../../../domain/usecase/adapter-interface/repository/taskRunnerRepository";

type TaskRow = {
  id: string;
  tenantId: string;
  employeeId: string;
  organizationId: string;
  taskTypeId: string;
  title: string;
  body: string;
  status: TaskStatus;
  heldReason: string | null;
  operatorGuided: number;
  position: number;
  round: number;
  estimatedMinutes: number | null;
  estimatedFinishAt: string | null;
  startedAt: string | null;
  createdAt: string;
};

type StepRow = {
  id: string;
  tenantId: string;
  taskId: string;
  position: number;
  round: number;
  kind: TaskStepKind;
  status: "waiting" | "done";
  instruction: string;
};

type StepRunRow = {
  id: string;
  tenantId: string;
  taskStepId: string;
  startedAt: string;
  endedAt: string | null;
  result: "passed" | "failed" | null;
  output: string | null;
  error: string | null;
};

type ResultRow = {
  id: string;
  tenantId: string;
  taskId: string;
  version: number;
  round: number;
  body: string;
  status: TaskResultStatus;
  createdAt: string;
};

const HELD_REASON_DB_VALUES: Record<TaskHeldReason, string> = {
  operator_consultation: "operator_consultation",
  customer_consultation: "customer_consultation",
  account_expired: "account_expired",
  contract_stopped: "contract_stopped",
};

function heldReasonToDb(reason: TaskHeldReason | null): string | null {
  return reason === null ? null : HELD_REASON_DB_VALUES[reason];
}

function heldReasonOf(value: string | null): TaskHeldReason | null {
  if (value === null) {
    return null;
  }
  const found = (Object.keys(HELD_REASON_DB_VALUES) as TaskHeldReason[]).find(
    (reason) => HELD_REASON_DB_VALUES[reason] === value,
  );
  if (found === undefined) {
    throw new Error(`held_reason の値が不正です: ${value}`);
  }
  return found;
}

const TASK_COLUMNS =
  "id, tenant_id AS tenantId, employee_id AS employeeId, organization_id AS organizationId, task_type_id AS taskTypeId, title, body, status, held_reason AS heldReason, operator_guided AS operatorGuided, position, estimated_minutes AS estimatedMinutes, estimated_finish_at AS estimatedFinishAt, started_at AS startedAt, created_at AS createdAt";

function taskOf(row: TaskRow): Task {
  return {
    id: row.id,
    tenantId: row.tenantId,
    employeeId: row.employeeId,
    organizationId: row.organizationId,
    taskTypeId: row.taskTypeId,
    title: row.title,
    body: row.body,
    status: row.status,
    heldReason: heldReasonOf(row.heldReason),
    operatorGuided: row.operatorGuided === 1,
    position: row.position,
    estimatedMinutes: row.estimatedMinutes,
    estimatedFinishAt: row.estimatedFinishAt,
    startedAt: row.startedAt,
    createdAt: row.createdAt,
  };
}

export class D1TaskRunnerRepository
  implements TaskRunnerRepository, OperatorConsultationReplyRepository
{
  public constructor(private readonly database: D1Database) {}

  public async findEmployee(
    tenantId: string,
    employeeId: string,
  ): Promise<TaskRunnerEmployee | null> {
    const employee = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId FROM employees WHERE tenant_id = ? AND id = ?",
      )
      .bind(tenantId, employeeId)
      .first<{ id: string; tenantId: string }>();
    if (!employee) {
      return null;
    }
    const organizations = await this.database
      .prepare(
        "SELECT organization_id AS organizationId FROM employee_organizations WHERE tenant_id = ? AND employee_id = ?",
      )
      .bind(tenantId, employeeId)
      .all<{ organizationId: string }>();
    const contract = await this.database
      .prepare(
        "SELECT monthly_salary_yen AS monthlySalaryYen FROM employee_contracts WHERE tenant_id = ? AND employee_id = ? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1",
      )
      .bind(tenantId, employeeId)
      .first<{ monthlySalaryYen: number }>();
    return {
      id: employee.id,
      tenantId: employee.tenantId,
      organizationIds: organizations.results.map((row) => row.organizationId),
      monthlySalaryYen: contract?.monthlySalaryYen ?? null,
    };
  }

  public async findEmployeeSelectedAiModel(
    tenantId: string,
    employeeId: string,
  ): Promise<OperatorSelectableAiModelName | null> {
    const employee = await this.database
      .prepare(
        "SELECT selected_ai_model AS aiModel FROM employees WHERE tenant_id = ? AND id = ?",
      )
      .bind(tenantId, employeeId)
      .first<{ aiModel: OperatorSelectableAiModelName | null }>();
    return employee?.aiModel ?? null;
  }

  public async findWorkingTask(
    tenantId: string,
    employeeId: string,
  ): Promise<Task | null> {
    const row = await this.database
      .prepare(
        `SELECT ${TASK_COLUMNS} FROM tasks WHERE tenant_id = ? AND employee_id = ? AND status = 'working'`,
      )
      .bind(tenantId, employeeId)
      .first<TaskRow>();
    return row ? taskOf(row) : null;
  }

  public async listWaitingTasks(
    tenantId: string,
    employeeId: string,
  ): Promise<Task[]> {
    const rows = await this.database
      .prepare(
        `SELECT ${TASK_COLUMNS} FROM tasks WHERE tenant_id = ? AND employee_id = ? AND status = 'waiting' ORDER BY position`,
      )
      .bind(tenantId, employeeId)
      .all<TaskRow>();
    return rows.results.map(taskOf);
  }

  public async findDeliveredRevisionTask(
    tenantId: string,
    employeeId: string,
  ): Promise<Task | null> {
    return this.database
      .prepare(
        `SELECT t.id, t.tenant_id AS tenantId, t.employee_id AS employeeId,
          t.organization_id AS organizationId, t.task_type_id AS taskTypeId,
          t.title, t.body, t.status, t.held_reason AS heldReason,
          t.operator_guided AS operatorGuided, t.estimated_minutes AS estimatedMinutes,
          t.estimated_finish_at AS estimatedFinishAt, t.started_at AS startedAt,
          t.position, t.source_chat_message_id AS sourceEmployeeChatMessageId,
          t.created_at AS createdAt
         FROM tasks t
         JOIN task_results r ON r.tenant_id = t.tenant_id AND r.task_id = t.id
         JOIN task_result_revision_requests q ON q.tenant_id = r.tenant_id AND q.task_result_id = r.id
         WHERE t.tenant_id = ? AND t.employee_id = ? AND t.status = 'delivered'
           AND q.resolved_task_result_id IS NULL
         LIMIT 1`,
      )
      .bind(tenantId, employeeId)
      .first<Task>();
  }

  public async findTask(
    tenantId: string,
    taskId: string,
  ): Promise<Task | null> {
    const row = await this.database
      .prepare(
        `SELECT ${TASK_COLUMNS} FROM tasks WHERE tenant_id = ? AND id = ?`,
      )
      .bind(tenantId, taskId)
      .first<TaskRow>();
    return row ? taskOf(row) : null;
  }

  public async claimWaitingTask(task: Task): Promise<boolean> {
    try {
      const result = await this.database
        .prepare(
          "UPDATE tasks SET status = ?, held_reason = NULL, started_at = ? WHERE tenant_id = ? AND id = ? AND status = 'waiting'",
        )
        .bind(task.status, task.startedAt, task.tenantId, task.id)
        .run();
      return result.meta.changes === 1;
    } catch (error) {
      if (error instanceof Error && error.message.includes("UNIQUE")) {
        return false;
      }
      throw error;
    }
  }

  public async saveTask(task: Task): Promise<void> {
    try {
      await this.database
        .prepare(
          "UPDATE tasks SET status = ?, held_reason = ?, operator_guided = ?, estimated_minutes = ?, estimated_finish_at = ?, started_at = ? WHERE tenant_id = ? AND id = ?",
        )
        .bind(
          task.status,
          heldReasonToDb(task.heldReason),
          task.operatorGuided ? 1 : 0,
          task.estimatedMinutes,
          task.estimatedFinishAt,
          task.startedAt,
          task.tenantId,
          task.id,
        )
        .run();
    } catch (error) {
      if (error instanceof Error && error.message.includes("UNIQUE")) {
        throw new DomainError(
          "conflict",
          "AI社員は作業中の仕事を 1 つしか持てません",
        );
      }
      throw error;
    }
  }

  public async listSteps(
    tenantId: string,
    taskId: string,
  ): Promise<TaskStep[]> {
    const rows = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_id AS taskId, position, round, kind, status, instruction FROM task_steps WHERE tenant_id = ? AND task_id = ? ORDER BY position",
      )
      .bind(tenantId, taskId)
      .all<StepRow>();
    return rows.results;
  }

  public async insertSteps(steps: TaskStep[]): Promise<void> {
    await this.database.batch(
      steps.map((step) =>
        this.database
          .prepare(
            "INSERT INTO task_steps (id, tenant_id, task_id, position, round, status, instruction, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            step.id,
            step.tenantId,
            step.taskId,
            step.position,
            step.round ?? 0,
            step.status,
            step.instruction,
            step.kind,
          ),
      ),
    );
  }

  public async findStep(
    tenantId: string,
    stepId: string,
  ): Promise<TaskStep | null> {
    return this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_id AS taskId, position, round, kind, status, instruction FROM task_steps WHERE tenant_id = ? AND id = ?",
      )
      .bind(tenantId, stepId)
      .first<StepRow>();
  }

  public async saveStep(step: TaskStep): Promise<void> {
    await this.database
      .prepare(
        "UPDATE task_steps SET status = ? WHERE tenant_id = ? AND id = ?",
      )
      .bind(step.status, step.tenantId, step.id)
      .run();
  }

  public async insertStepRun(run: TaskStepRun): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO task_step_runs (id, tenant_id, task_step_id, started_at, ended_at, result, output, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        run.id,
        run.tenantId,
        run.taskStepId,
        run.startedAt,
        run.endedAt,
        run.result,
        run.output,
        run.error,
      )
      .run();
  }

  public async saveStepRun(run: TaskStepRun): Promise<void> {
    await this.database
      .prepare(
        "UPDATE task_step_runs SET ended_at = ?, result = ?, output = ?, error = ? WHERE tenant_id = ? AND id = ?",
      )
      .bind(
        run.endedAt,
        run.result,
        run.output,
        run.error,
        run.tenantId,
        run.id,
      )
      .run();
  }

  public async findStepRun(
    tenantId: string,
    runId: string,
  ): Promise<TaskStepRun | null> {
    return this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_step_id AS taskStepId, started_at AS startedAt, ended_at AS endedAt, result, output, error FROM task_step_runs WHERE tenant_id = ? AND id = ?",
      )
      .bind(tenantId, runId)
      .first<StepRunRow>();
  }

  public async listStepRuns(
    tenantId: string,
    stepId: string,
  ): Promise<TaskStepRun[]> {
    const rows = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_step_id AS taskStepId, started_at AS startedAt, ended_at AS endedAt, result, output, error FROM task_step_runs WHERE tenant_id = ? AND task_step_id = ? ORDER BY started_at, rowid",
      )
      .bind(tenantId, stepId)
      .all<StepRunRow>();
    return rows.results;
  }

  public async insertAiUsage(usage: TaskStepRunAiUsage): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO task_step_run_ai_usages (id, tenant_id, task_step_run_id, model, input_tokens, output_tokens, cost_yen) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        usage.id,
        usage.tenantId,
        usage.taskStepRunId,
        usage.model,
        usage.inputTokens,
        usage.outputTokens,
        usage.costYen,
      )
      .run();
  }

  public async insertPlanningAiUsage(
    usage: TaskPlanningAiUsage,
  ): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO task_planning_ai_usages (id, tenant_id, task_id, model, input_tokens, output_tokens, cost_yen, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        usage.id,
        usage.tenantId,
        usage.taskId,
        usage.model,
        usage.inputTokens,
        usage.outputTokens,
        usage.costYen,
        usage.createdAt,
      )
      .run();
  }

  public async listAiUsageCosts(
    tenantId: string,
    fromIso: string,
    toIso: string,
  ): Promise<TaskRunnerAiUsageCost[]> {
    const rows = await this.database
      .prepare(
        `SELECT u.model AS model, u.cost_yen AS costYen, r.started_at AS startedAt
         FROM task_step_run_ai_usages u
         JOIN task_step_runs r ON r.tenant_id = u.tenant_id AND r.id = u.task_step_run_id
         WHERE u.tenant_id = ? AND r.started_at >= ? AND r.started_at < ?
         UNION ALL
         SELECT model, cost_yen AS costYen, created_at AS startedAt
         FROM task_planning_ai_usages
         WHERE tenant_id = ? AND created_at >= ? AND created_at < ?`,
      )
      .bind(tenantId, fromIso, toIso, tenantId, fromIso, toIso)
      .all<{
        model: EmployeeAiModelName;
        costYen: number;
        startedAt: string;
      }>();
    return rows.results;
  }

  public async listResults(
    tenantId: string,
    taskId: string,
  ): Promise<TaskResult[]> {
    const rows = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_id AS taskId, version, round, body, status, created_at AS createdAt FROM task_results WHERE tenant_id = ? AND task_id = ? ORDER BY version",
      )
      .bind(tenantId, taskId)
      .all<ResultRow>();
    return rows.results;
  }

  public async listRevisionRequests(
    tenantId: string,
    taskId: string,
  ): Promise<TaskResultRevisionRequest[]> {
    const rows = await this.database
      .prepare(
        "SELECT r.id, r.tenant_id AS tenantId, r.task_result_id AS taskResultId, r.start_line AS startLine, r.end_line AS endLine, r.body, r.requested_by_user_id AS requestedByUserId, r.resolved_task_result_id AS resolvedTaskResultId, r.round, r.created_at AS createdAt FROM task_result_revision_requests r JOIN task_results t ON t.id = r.task_result_id AND t.tenant_id = r.tenant_id WHERE r.tenant_id = ? AND t.task_id = ? ORDER BY r.created_at, r.id",
      )
      .bind(tenantId, taskId)
      .all<TaskResultRevisionRequest>();
    return rows.results;
  }

  public async startTaskRevisionRound(input: {
    tenantId: string;
    taskId: string;
    steps: TaskStep[];
    revisionRequestIds: string[];
    estimatedMinutes: number;
    estimatedFinishAt: string;
  }): Promise<void> {
    const statements = [
      ...input.steps.map((step) =>
        this.database
          .prepare(
            "INSERT INTO task_steps (id, tenant_id, task_id, position, round, status, instruction, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            step.id,
            step.tenantId,
            step.taskId,
            step.position,
            step.round ?? 0,
            step.status,
            step.instruction,
            step.kind,
          ),
      ),
      ...input.revisionRequestIds.map((requestId) =>
        this.database
          .prepare(
            "UPDATE task_result_revision_requests SET round = (SELECT round FROM task_steps WHERE tenant_id = ? AND task_id = ? AND round > 0 ORDER BY round DESC LIMIT 1) WHERE tenant_id = ? AND id = ? AND resolved_task_result_id IS NULL",
          )
          .bind(input.tenantId, input.taskId, input.tenantId, requestId),
      ),
      this.database
        .prepare(
          "UPDATE tasks SET estimated_minutes = ?, estimated_finish_at = ? WHERE tenant_id = ? AND id = ?",
        )
        .bind(
          input.estimatedMinutes,
          input.estimatedFinishAt,
          input.tenantId,
          input.taskId,
        ),
    ];
    await this.database.batch(statements);
  }

  public async deliverTaskResultAtomic(input: {
    tenantId: string;
    taskId: string;
    taskResultId: string;
    revisionRequestIds: string[];
  }): Promise<void> {
    const statements = [
      this.database
        .prepare(
          "UPDATE task_results SET status = 'delivered' WHERE tenant_id = ? AND id = ? AND EXISTS (SELECT 1 FROM tasks WHERE tenant_id = ? AND id = ? AND status IN ('working', 'delivered'))",
        )
        .bind(input.tenantId, input.taskResultId, input.tenantId, input.taskId),
      ...input.revisionRequestIds.map((requestId) =>
        this.database
          .prepare(
            "UPDATE task_result_revision_requests SET resolved_task_result_id = ? WHERE tenant_id = ? AND id = ? AND resolved_task_result_id IS NULL",
          )
          .bind(input.taskResultId, input.tenantId, requestId),
      ),
      this.database
        .prepare(
          "UPDATE task_steps SET status = 'done' WHERE tenant_id = ? AND task_id = ? AND kind = 'deliver' AND round = (SELECT round FROM task_results WHERE tenant_id = ? AND id = ?)",
        )
        .bind(input.tenantId, input.taskId, input.tenantId, input.taskResultId),
      this.database
        .prepare(
          "UPDATE task_step_runs SET ended_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), result = 'passed', output = COALESCE(output, ''), error = NULL WHERE tenant_id = ? AND task_step_id IN (SELECT id FROM task_steps WHERE tenant_id = ? AND task_id = ? AND kind = 'deliver' AND round = (SELECT round FROM task_results WHERE tenant_id = ? AND id = ?)) AND ended_at IS NULL",
        )
        .bind(
          input.tenantId,
          input.tenantId,
          input.taskId,
          input.tenantId,
          input.taskResultId,
        ),
      this.database
        .prepare(
          `UPDATE tasks SET status = CASE WHEN EXISTS (SELECT 1 FROM task_result_revision_requests q JOIN task_results r ON r.id = q.task_result_id WHERE q.tenant_id = tasks.tenant_id AND r.task_id = tasks.id AND q.resolved_task_result_id IS NULL) THEN 'waiting' ELSE 'delivered' END, held_reason = NULL WHERE tenant_id = ? AND id = ? AND status = 'working'`,
        )
        .bind(input.tenantId, input.taskId),
    ];
    await this.database.batch(statements);
  }

  public async findResult(
    tenantId: string,
    resultId: string,
  ): Promise<TaskResult | null> {
    return this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_id AS taskId, version, round, body, status, created_at AS createdAt FROM task_results WHERE tenant_id = ? AND id = ?",
      )
      .bind(tenantId, resultId)
      .first<ResultRow>();
  }

  public async saveResult(result: TaskResult): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO task_results (id, tenant_id, task_id, version, round, body, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET status = excluded.status",
      )
      .bind(
        result.id,
        result.tenantId,
        result.taskId,
        result.version,
        result.round ?? 0,
        result.body,
        result.status,
        result.createdAt,
      )
      .run();
  }

  public async insertResultSources(sources: TaskResultSource[]): Promise<void> {
    if (sources.length === 0) {
      return;
    }
    await this.database.batch(
      sources.map((source) =>
        this.database
          .prepare(
            "INSERT INTO task_result_sources (id, tenant_id, task_result_id, source) VALUES (?, ?, ?, ?)",
          )
          .bind(source.id, source.tenantId, source.taskResultId, source.source),
      ),
    );
  }

  public async listResultSources(
    tenantId: string,
    resultId: string,
  ): Promise<TaskResultSource[]> {
    const rows = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_result_id AS taskResultId, source FROM task_result_sources WHERE tenant_id = ? AND task_result_id = ?",
      )
      .bind(tenantId, resultId)
      .all<TaskResultSource>();
    return rows.results;
  }

  public async insertResultReview(
    review: TaskResultReview,
    findings: TaskResultReviewFinding[],
  ): Promise<void> {
    await this.database.batch([
      this.database
        .prepare(
          "INSERT INTO task_result_reviews (id, tenant_id, task_result_id, reviewer, status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(
          review.id,
          review.tenantId,
          review.taskResultId,
          review.reviewer,
          review.status,
          review.createdAt,
        ),
      ...findings.map((finding) =>
        this.database
          .prepare(
            "INSERT INTO task_result_review_findings (id, tenant_id, task_result_review_id, body, line) VALUES (?, ?, ?, ?, ?)",
          )
          .bind(
            finding.id,
            finding.tenantId,
            finding.taskResultReviewId,
            finding.body,
            finding.line,
          ),
      ),
    ]);
  }

  public async listResultReviews(
    tenantId: string,
    resultId: string,
  ): Promise<
    { review: TaskResultReview; findings: TaskResultReviewFinding[] }[]
  > {
    const reviews = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_result_id AS taskResultId, reviewer, status, created_at AS createdAt FROM task_result_reviews WHERE tenant_id = ? AND task_result_id = ? ORDER BY created_at, rowid",
      )
      .bind(tenantId, resultId)
      .all<TaskResultReview>();
    const result: {
      review: TaskResultReview;
      findings: TaskResultReviewFinding[];
    }[] = [];
    for (const review of reviews.results) {
      const findings = await this.database
        .prepare(
          "SELECT id, tenant_id AS tenantId, task_result_review_id AS taskResultReviewId, body, line FROM task_result_review_findings WHERE tenant_id = ? AND task_result_review_id = ?",
        )
        .bind(tenantId, review.id)
        .all<TaskResultReviewFinding>();
      result.push({ review, findings: findings.results });
    }
    return result;
  }

  public async insertOperatorConsultation(
    consultation: OperatorConsultation,
    message: OperatorConsultationMessage,
  ): Promise<void> {
    await this.database.batch([
      this.database
        .prepare(
          "INSERT INTO operator_consultations (id, tenant_id, task_id, status, created_at, reason) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(
          consultation.id,
          consultation.tenantId,
          consultation.taskId,
          consultation.status,
          consultation.createdAt,
          consultation.reason,
        ),
      this.database
        .prepare(
          "INSERT INTO operator_consultation_messages (id, tenant_id, operator_consultation_id, body, created_at) VALUES (?, ?, ?, ?, ?)",
        )
        .bind(
          message.id,
          message.tenantId,
          message.operatorConsultationId,
          message.body,
          message.createdAt,
        ),
    ]);
  }

  public async findOperatorConsultation(
    consultationId: string,
  ): Promise<OperatorConsultation | null> {
    return this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_id AS taskId, reason, status, created_at AS createdAt FROM operator_consultations WHERE id = ?",
      )
      .bind(consultationId)
      .first<OperatorConsultation>();
  }

  public async saveOperatorConsultation(
    consultation: OperatorConsultation,
  ): Promise<void> {
    await this.database
      .prepare(
        "UPDATE operator_consultations SET status = ? WHERE tenant_id = ? AND id = ?",
      )
      .bind(consultation.status, consultation.tenantId, consultation.id)
      .run();
  }

  public async insertOperatorConsultationMessage(
    message: OperatorConsultationMessage,
  ): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO operator_consultation_messages (id, tenant_id, operator_consultation_id, author, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(
        message.id,
        message.tenantId,
        message.operatorConsultationId,
        message.author,
        message.body,
        message.createdAt,
      )
      .run();
    if (message.author === "operator") {
      await this.database
        .prepare(
          "UPDATE operator_consultations SET employee_reply_claim_token = NULL, employee_reply_claimed_at = NULL WHERE id = ?",
        )
        .bind(message.operatorConsultationId)
        .run();
    }
  }

  public async listOperatorConsultationMessages(
    tenantId: string,
    taskId: string,
  ): Promise<OperatorConsultationMessage[]> {
    const rows = await this.database
      .prepare(
        "SELECT m.id, m.tenant_id AS tenantId, m.operator_consultation_id AS operatorConsultationId, m.author, m.body, m.created_at AS createdAt FROM operator_consultation_messages m JOIN operator_consultations c ON c.id = m.operator_consultation_id AND c.tenant_id = m.tenant_id WHERE m.tenant_id = ? AND c.task_id = ? ORDER BY m.created_at, m.rowid",
      )
      .bind(tenantId, taskId)
      .all<OperatorConsultationMessage>();
    return rows.results;
  }

  public async listPendingOperatorReplies(): Promise<
    PendingOperatorConsultation[]
  > {
    const rows = await this.database
      .prepare(
        `SELECT c.id, c.tenant_id AS tenantId, m.id AS messageId, m.tenant_id AS messageTenantId,
        m.operator_consultation_id AS operatorConsultationId, m.author,
        m.body || char(10) || COALESCE((SELECT first_message.body FROM operator_consultation_messages first_message WHERE first_message.operator_consultation_id = c.id ORDER BY first_message.created_at, first_message.rowid LIMIT 1), '') AS body,
        m.created_at AS createdAt
       FROM operator_consultations c
       JOIN operator_consultation_messages m ON m.operator_consultation_id = c.id AND m.tenant_id = c.tenant_id
       WHERE (c.employee_reply_claim_token IS NULL OR julianday(c.employee_reply_claimed_at) <= julianday('now', '-10 minutes') OR m.created_at > c.employee_reply_claimed_at)
         AND m.rowid = (SELECT latest.rowid FROM operator_consultation_messages latest
                        WHERE latest.operator_consultation_id = c.id ORDER BY latest.created_at DESC, latest.rowid DESC LIMIT 1)
         AND m.author = 'operator'`,
      )
      .all<
        PendingOperatorConsultation["latestMessage"] & {
          id: string;
          tenantId: string;
          messageId: string;
          messageTenantId: string;
        }
      >();
    return rows.results.map((row) => ({
      id: row.id,
      tenantId: row.tenantId,
      latestMessage: {
        id: row.messageId,
        tenantId: row.messageTenantId,
        operatorConsultationId: row.operatorConsultationId,
        author: row.author,
        body: row.body,
        createdAt: row.createdAt,
      },
    }));
  }

  public async claimOperatorReply(
    id: string,
    token: string,
    claimedAt: string,
  ): Promise<boolean> {
    const result = await this.database
      .prepare(
        "UPDATE operator_consultations SET employee_reply_claim_token = ?, employee_reply_claimed_at = ? WHERE id = ? AND (employee_reply_claim_token IS NULL OR julianday(employee_reply_claimed_at) <= julianday('now', '-10 minutes') OR EXISTS (SELECT 1 FROM operator_consultation_messages WHERE operator_consultation_id = ? AND author = 'operator' AND created_at > employee_reply_claimed_at))",
      )
      .bind(token, claimedAt, id, id)
      .run();
    return result.meta.changes === 1;
  }

  public async insertEmployeeReply(
    consultationId: string,
    message: OperatorConsultationMessage,
    token: string,
  ): Promise<boolean> {
    const result = await this.database.batch([
      this.database
        .prepare(
          "INSERT INTO operator_consultation_messages (id, tenant_id, operator_consultation_id, author, body, created_at) SELECT ?, ?, ?, 'employee', ?, ? WHERE EXISTS (SELECT 1 FROM operator_consultations WHERE id = ? AND employee_reply_claim_token = ?)",
        )
        .bind(
          message.id,
          message.tenantId,
          consultationId,
          message.body,
          message.createdAt,
          consultationId,
          token,
        ),
    ]);
    return result[0]?.meta.changes === 1;
  }

  public async releaseOperatorReply(id: string, token: string): Promise<void> {
    await this.database
      .prepare(
        "UPDATE operator_consultations SET employee_reply_claim_token = NULL, employee_reply_claimed_at = NULL WHERE id = ? AND employee_reply_claim_token = ?",
      )
      .bind(id, token)
      .run();
  }

  public async insertCustomerConsultation(
    consultation: CustomerConsultation,
    options: CustomerConsultationOption[],
  ): Promise<void> {
    await this.database.batch([
      this.database
        .prepare(
          "INSERT INTO customer_consultations (id, tenant_id, task_id, operator_consultation_id, question, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(
          consultation.id,
          consultation.tenantId,
          consultation.taskId,
          consultation.operatorConsultationId,
          consultation.body,
          consultation.status,
          consultation.createdAt,
        ),
      ...options.map((option) =>
        this.database
          .prepare(
            "INSERT INTO customer_consultation_options (id, tenant_id, customer_consultation_id, position, label, effect) VALUES (?, ?, ?, ?, ?, ?)",
          )
          .bind(
            option.id,
            option.tenantId,
            option.customerConsultationId,
            option.position,
            option.label,
            option.consequence,
          ),
      ),
    ]);
  }

  public async saveTenantBudget(budget: TaskRunnerTenantBudget): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO tenant_ai_budgets (tenant_id, monthly_cap_yen, benefit_program, start_month, end_month, benefit_employee_id) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(tenant_id) DO UPDATE SET monthly_cap_yen = excluded.monthly_cap_yen, benefit_program = excluded.benefit_program, start_month = excluded.start_month, end_month = excluded.end_month, benefit_employee_id = excluded.benefit_employee_id",
      )
      .bind(
        budget.tenantId,
        budget.monthlyCapYen,
        budget.benefitProgram,
        budget.startMonth ?? null,
        budget.endMonth ?? null,
        budget.benefitEmployeeId ?? null,
      )
      .run();
  }

  public async tenantExists(tenantId: string): Promise<boolean> {
    return (
      (await this.database
        .prepare("SELECT 1 FROM tenants WHERE id = ?")
        .bind(tenantId)
        .first()) !== null
    );
  }

  public async saveTenantBenefit(
    budget: TaskRunnerTenantBudget,
    tenantLimit: number,
  ): Promise<boolean> {
    const result = await this.database
      .prepare(
        "UPDATE tenant_ai_budgets SET monthly_cap_yen = ?, benefit_program = ?, start_month = ?, end_month = ?, benefit_employee_id = ? WHERE tenant_id = ?",
      )
      .bind(
        budget.monthlyCapYen,
        budget.benefitProgram,
        budget.startMonth,
        budget.endMonth,
        budget.benefitEmployeeId ?? null,
        budget.tenantId,
      )
      .run();
    if ((result.meta.changes ?? 0) > 0) return true;
    const count = await this.database
      .prepare(
        "SELECT COUNT(*) AS count FROM tenant_ai_budgets WHERE benefit_program = 'venueHalfMonthly'",
      )
      .first<{ count: number }>();
    if ((count?.count ?? 0) >= tenantLimit) return false;
    await this.database
      .prepare(
        "INSERT INTO tenant_ai_budgets (tenant_id, monthly_cap_yen, benefit_program, start_month, end_month, benefit_employee_id) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(
        budget.tenantId,
        budget.monthlyCapYen,
        budget.benefitProgram,
        budget.startMonth,
        budget.endMonth,
        budget.benefitEmployeeId ?? null,
      )
      .run();
    return true;
  }

  public async listBenefitTenantCosts(
    now: Date,
  ): Promise<TaskRunnerBenefitTenantCost[]> {
    const budgets = await this.database
      .prepare(
        `SELECT b.tenant_id AS tenantId,
           b.start_month AS startMonth,
           b.end_month AS endMonth,
           b.benefit_employee_id AS benefitEmployeeId
         FROM tenant_ai_budgets b
         WHERE b.benefit_program = 'venueHalfMonthly' AND b.start_month IS NOT NULL AND b.end_month IS NOT NULL`,
      )
      .all<{
        tenantId: string;
        startMonth: string;
        endMonth: string;
        benefitEmployeeId: string | null;
      }>();
    const invoiceRows = await this.database
      .prepare(
        `SELECT i.tenant_id AS tenantId,
           i.employee_id AS employeeId,
           i.amount_yen AS amountYen,
           i.issued_at AS issuedAt
         FROM employee_contract_invoices i
         JOIN tenant_ai_budgets b ON b.tenant_id = i.tenant_id
         WHERE b.benefit_program = 'venueHalfMonthly' AND b.start_month IS NOT NULL AND b.end_month IS NOT NULL`,
      )
      .all<{
        tenantId: string;
        employeeId: string;
        amountYen: number;
        issuedAt: string;
      }>();
    const invoicesByTenant = new Map<string, TaskRunnerBenefitInvoice[]>();
    for (const row of invoiceRows.results) {
      invoicesByTenant.set(row.tenantId, [
        ...(invoicesByTenant.get(row.tenantId) ?? []),
        {
          employeeId: row.employeeId,
          month: employeeContractMonth(new Date(row.issuedAt)),
          amountYen: row.amountYen,
        },
      ]);
    }
    return Promise.all(
      budgets.results.map(async (budget) => {
        const elapsedMonths = elapsedBenefitMonths(budget.startMonth, now);
        const invoices = invoicesByTenant.get(budget.tenantId) ?? [];
        const contracts = await this.database
          .prepare(
            `SELECT c.employee_id AS employeeId,
               c.monthly_salary_yen AS monthlySalaryYen,
               c.started_at AS startedAt,
               c.ended_at AS endedAt
             FROM employee_contracts c
             WHERE c.tenant_id = ?`,
          )
          .bind(budget.tenantId)
          .all<TaskRunnerBenefitContract>();
        if (elapsedMonths === 0) {
          return {
            ...budget,
            contracts: contracts.results,
            invoices,
            costYen: 0,
            elapsedMonths,
          };
        }
        const [year = 0, month = 1] = budget.startMonth.split("-").map(Number);
        const from = new Date(
          Date.UTC(year, month - 1, 1) - 9 * 60 * 60 * 1000,
        ).toISOString();
        const toIso = new Date(
          Date.UTC(year, month - 1 + elapsedMonths, 1) - 9 * 60 * 60 * 1000,
        ).toISOString();
        const usage = await this.database
          .prepare(
            `SELECT COALESCE(SUM(x.cost_yen), 0) AS costYen FROM (
               SELECT u.cost_yen AS cost_yen, r.started_at AS at FROM task_step_run_ai_usages u JOIN task_step_runs r ON r.tenant_id = u.tenant_id AND r.id = u.task_step_run_id WHERE u.tenant_id = ?
               UNION ALL
               SELECT p.cost_yen AS cost_yen, p.created_at AS at FROM task_planning_ai_usages p WHERE p.tenant_id = ?
             ) x WHERE x.at >= ? AND x.at < ?`,
          )
          .bind(budget.tenantId, budget.tenantId, from, toIso)
          .first<{ costYen: number }>();
        return {
          ...budget,
          contracts: contracts.results,
          invoices,
          costYen: usage?.costYen ?? 0,
          elapsedMonths,
        };
      }),
    );
  }

  public async listContractedEmployees(
    tenantId: string,
  ): Promise<TaskRunnerContractedEmployee[]> {
    const result = await this.database
      .prepare(
        `SELECT e.id AS id, e.name AS name
         FROM employee_contracts c
         JOIN employees e ON e.id = c.employee_id
         WHERE c.tenant_id = ? AND c.ended_at IS NULL
         ORDER BY c.started_at, e.id`,
      )
      .bind(tenantId)
      .all<TaskRunnerContractedEmployee>();
    return result.results;
  }

  public async findOperatorNotice(
    kind: OperatorNotice["kind"],
  ): Promise<OperatorNotice | null> {
    return this.database
      .prepare(
        "SELECT id, kind, body, created_at AS createdAt FROM operator_notices WHERE kind = ?",
      )
      .bind(kind)
      .first<OperatorNotice>();
  }

  public async insertOperatorNotice(notice: OperatorNotice): Promise<void> {
    await this.database
      .prepare(
        "INSERT OR IGNORE INTO operator_notices (id, kind, body, created_at) VALUES (?, ?, ?, ?)",
      )
      .bind(notice.id, notice.kind, notice.body, notice.createdAt)
      .run();
  }

  public async claimOperatorNoticeMail(
    kind: OperatorNotice["kind"],
    sentAt: string,
  ): Promise<boolean> {
    const result = await this.database
      .prepare(
        "UPDATE operator_notices SET mail_sent_at = ? WHERE kind = ? AND mail_sent_at IS NULL",
      )
      .bind(sentAt, kind)
      .run();
    return (result.meta.changes ?? 0) > 0;
  }

  public async releaseOperatorNoticeMail(
    kind: OperatorNotice["kind"],
  ): Promise<void> {
    await this.database
      .prepare("UPDATE operator_notices SET mail_sent_at = NULL WHERE kind = ?")
      .bind(kind)
      .run();
  }

  public async findTenantBudget(
    tenantId: string,
  ): Promise<TaskRunnerTenantBudget | null> {
    return this.database
      .prepare(
        "SELECT tenant_id AS tenantId, monthly_cap_yen AS monthlyCapYen, benefit_program AS benefitProgram, start_month AS startMonth, end_month AS endMonth, benefit_employee_id AS benefitEmployeeId FROM tenant_ai_budgets WHERE tenant_id = ?",
      )
      .bind(tenantId)
      .first<TaskRunnerTenantBudget>();
  }
}

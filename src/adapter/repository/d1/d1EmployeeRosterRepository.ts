import type { Employee } from "../../../domain/entity/employee";
import type { EmployeeContract } from "../../../domain/entity/employeeContract";
import { employeeContractMonth } from "../../../domain/entity/employeeContract";
import type {
  EmployeeContractInvoice,
  EmployeeContractInvoiceStatus,
} from "../../../domain/entity/employeeContractInvoice";
import type { EmployeeInstruction } from "../../../domain/entity/employeeInstruction";
import type {
  EmployeeWorkResult,
  EmployeeWorkRun,
  EmployeeWorkStep,
  EmployeeWorkTask,
  EmployeeWorkTaskStatus,
} from "../../../domain/entity/employeeWork";
import type {
  Occupation,
  OccupationTaskType,
} from "../../../domain/entity/occupation";
import type {
  EmployeeHireRecord,
  EmployeeRosterEntry,
  EmployeeRosterRepository,
} from "../../../domain/usecase/adapter-interface/repository/employeeRosterRepository";
import { TASK_RESULT_NO_FAILED_REVIEW_CONDITION } from "./taskResultPassedOnlyCondition";

type EntryRow = {
  id: string;
  tenant_id: string;
  name: string;
  occupation_id: string;
  photo_key: string | null;
  created_at: string;
  contract_id: string;
  monthly_salary_yen: number;
  started_at: string;
  ended_at: string | null;
  organization_ids: string | null;
};

type OccupationRow = {
  id: string;
  name: string;
  monthly_salary_yen: number;
  monthly_pay_yen: number | null;
  bonus_yen: number | null;
  social_insurance_yen: number | null;
  welfare_yen: number | null;
  seat_and_tools_yen: number | null;
  recruiting_yen: number | null;
  monthly_work_hours: number | null;
};

type OccupationTaskTypeRow = {
  id: string;
  occupation_id: string;
  name: string;
};

type OccupationTaskTypeCheckRow = {
  task_type_id: string;
  name: string;
};

const ENTRY_SELECT = `SELECT e.id, e.tenant_id, e.name, e.occupation_id, e.photo_key, e.created_at,
  c.id AS contract_id, c.monthly_salary_yen, c.started_at, c.ended_at,
  (SELECT group_concat(o.organization_id) FROM employee_organizations o WHERE o.tenant_id = e.tenant_id AND o.employee_id = e.id) AS organization_ids
  FROM employees e
  JOIN employee_contracts c ON c.tenant_id = e.tenant_id AND c.employee_id = e.id
  WHERE e.tenant_id = ?1`;

const entryOf = (row: EntryRow): EmployeeRosterEntry => ({
  employee: {
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    occupationId: row.occupation_id,
    photoKey: row.photo_key,
    createdAt: row.created_at,
  },
  contract: {
    id: row.contract_id,
    tenantId: row.tenant_id,
    employeeId: row.id,
    monthlySalaryYen: row.monthly_salary_yen,
    startedAt: row.started_at,
    endedAt: row.ended_at,
  },
  organizationIds: row.organization_ids?.split(",") ?? [],
});

const occupationOf = (
  row: OccupationRow,
  taskTypes: OccupationTaskType[],
): Occupation => ({
  id: row.id,
  name: row.name,
  monthlySalaryYen: row.monthly_salary_yen,
  employeeCost:
    row.monthly_pay_yen === null ||
    row.bonus_yen === null ||
    row.social_insurance_yen === null ||
    row.welfare_yen === null ||
    row.seat_and_tools_yen === null ||
    row.recruiting_yen === null ||
    row.monthly_work_hours === null
      ? null
      : {
          monthlyPayYen: row.monthly_pay_yen,
          bonusYen: row.bonus_yen,
          socialInsuranceYen: row.social_insurance_yen,
          welfareYen: row.welfare_yen,
          seatAndToolsYen: row.seat_and_tools_yen,
          recruitingYen: row.recruiting_yen,
          monthlyWorkHours: row.monthly_work_hours,
        },
  taskTypes,
});

const placeholders = (count: number) =>
  Array.from({ length: count }, (_, index) => `?${index + 2}`).join(",");

const EMPLOYEE_TASKS =
  "SELECT id FROM tasks WHERE tenant_id = ?1 AND employee_id = ?2";
const EMPLOYEE_STEPS = `SELECT id FROM task_steps WHERE tenant_id = ?1 AND task_id IN (${EMPLOYEE_TASKS})`;
const TASK_RESULTS = `SELECT id FROM task_results WHERE tenant_id = ?1 AND task_id IN (${EMPLOYEE_TASKS})`;

const EMPLOYEE_WORK_DELETE_STATEMENTS = [
  `DELETE FROM task_result_review_findings WHERE tenant_id = ?1 AND task_result_review_id IN (SELECT id FROM task_result_reviews WHERE tenant_id = ?1 AND task_result_id IN (${TASK_RESULTS}))`,
  `DELETE FROM task_result_reviews WHERE tenant_id = ?1 AND task_result_id IN (${TASK_RESULTS})`,
  `DELETE FROM task_result_sources WHERE tenant_id = ?1 AND task_result_id IN (${TASK_RESULTS})`,
  `DELETE FROM task_result_revision_requests WHERE tenant_id = ?1 AND task_result_id IN (${TASK_RESULTS})`,
  `DELETE FROM task_results WHERE tenant_id = ?1 AND task_id IN (${EMPLOYEE_TASKS})`,
  `DELETE FROM task_step_runs WHERE tenant_id = ?1 AND task_step_id IN (${EMPLOYEE_STEPS}) AND id NOT IN (SELECT task_step_run_id FROM task_step_run_ai_usages WHERE tenant_id = ?1)`,
  `UPDATE task_step_runs SET result = NULL, output = NULL, error = NULL WHERE tenant_id = ?1 AND task_step_id IN (${EMPLOYEE_STEPS})`,
  `DELETE FROM task_steps WHERE tenant_id = ?1 AND task_id IN (${EMPLOYEE_TASKS})`,
  `DELETE FROM task_files WHERE tenant_id = ?1 AND task_id IN (${EMPLOYEE_TASKS})`,
  `DELETE FROM operator_consultation_messages WHERE tenant_id = ?1 AND operator_consultation_id IN (SELECT id FROM operator_consultations WHERE tenant_id = ?1 AND task_id IN (${EMPLOYEE_TASKS}))`,
  `DELETE FROM operator_consultations WHERE tenant_id = ?1 AND task_id IN (${EMPLOYEE_TASKS})`,
  `DELETE FROM customer_consultation_options WHERE tenant_id = ?1 AND customer_consultation_id IN (SELECT id FROM customer_consultations WHERE tenant_id = ?1 AND task_id IN (${EMPLOYEE_TASKS}))`,
  `DELETE FROM customer_consultations WHERE tenant_id = ?1 AND task_id IN (${EMPLOYEE_TASKS})`,
  `UPDATE employee_chat_messages SET task_id = NULL WHERE tenant_id = ?1 AND task_id IN (${EMPLOYEE_TASKS})`,
  "DELETE FROM tasks WHERE tenant_id = ?1 AND employee_id = ?2",
];

export class D1EmployeeRosterRepository implements EmployeeRosterRepository {
  constructor(private readonly database: D1Database) {}

  async listEntries(tenantId: string): Promise<EmployeeRosterEntry[]> {
    const rows = await this.database
      .prepare(`${ENTRY_SELECT} ORDER BY e.created_at, e.name`)
      .bind(tenantId)
      .all<EntryRow>();
    return rows.results.map(entryOf);
  }

  async findEntry(tenantId: string, employeeId: string) {
    const row = await this.database
      .prepare(`${ENTRY_SELECT} AND e.id = ?2`)
      .bind(tenantId, employeeId)
      .first<EntryRow>();
    return row ? entryOf(row) : null;
  }

  async findEntryByContractId(tenantId: string, contractId: string) {
    const row = await this.database
      .prepare(`${ENTRY_SELECT} AND c.id = ?2`)
      .bind(tenantId, contractId)
      .first<EntryRow>();
    return row ? entryOf(row) : null;
  }

  async listOccupations(): Promise<Occupation[]> {
    const [occupations, taskTypes, checks] = await Promise.all([
      this.database
        .prepare(
          "SELECT o.id, o.name, o.monthly_salary_yen, c.monthly_pay_yen, c.bonus_yen, c.social_insurance_yen, c.welfare_yen, c.seat_and_tools_yen, c.recruiting_yen, c.monthly_work_hours FROM occupations o LEFT JOIN occupation_employee_costs c ON c.occupation_id = o.id ORDER BY o.monthly_salary_yen DESC, o.name",
        )
        .all<OccupationRow>(),
      this.database
        .prepare(
          "SELECT id, occupation_id, name FROM task_types ORDER BY created_at, rowid",
        )
        .all<OccupationTaskTypeRow>(),
      this.database
        .prepare(
          "SELECT task_type_id, name FROM task_type_checks ORDER BY position",
        )
        .all<OccupationTaskTypeCheckRow>(),
    ]);
    return occupations.results.map((occupation) =>
      occupationOf(
        occupation,
        taskTypes.results
          .filter((taskType) => taskType.occupation_id === occupation.id)
          .map((taskType) => ({
            id: taskType.id,
            name: taskType.name,
            checks: checks.results
              .filter((check) => check.task_type_id === taskType.id)
              .map((check) => check.name),
          })),
      ),
    );
  }

  async listTasks(
    tenantId: string,
    employeeIds: string[],
  ): Promise<EmployeeWorkTask[]> {
    if (employeeIds.length === 0) return [];
    const rows = await this.database
      .prepare(
        `SELECT * FROM tasks WHERE tenant_id = ?1 AND employee_id IN (${placeholders(employeeIds.length)}) ORDER BY position, created_at`,
      )
      .bind(tenantId, ...employeeIds)
      .all<{
        id: string;
        employee_id: string;
        organization_id: string;
        title: string;
        status: EmployeeWorkTaskStatus;
        position: number;
        held_reason?: string | null;
        estimated_finish_at?: string | null;
      }>();
    return rows.results.map((row) => ({
      id: row.id,
      employeeId: row.employee_id,
      organizationId: row.organization_id,
      title: row.title,
      status: row.status,
      position: row.position,
      heldReason: row.held_reason ?? null,
      estimatedFinishAt: row.estimated_finish_at ?? null,
    }));
  }

  async listSteps(
    tenantId: string,
    taskId: string,
  ): Promise<EmployeeWorkStep[]> {
    const rows = await this.database
      .prepare(
        "SELECT position, status, instruction FROM task_steps WHERE tenant_id = ?1 AND task_id = ?2 ORDER BY position",
      )
      .bind(tenantId, taskId)
      .all<EmployeeWorkStep>();
    return rows.results;
  }

  async listRuns(
    tenantId: string,
    employeeIds: string[],
  ): Promise<EmployeeWorkRun[]> {
    if (employeeIds.length === 0) return [];
    const rows = await this.database
      .prepare(
        `SELECT s.task_id AS taskId, t.employee_id AS employeeId, r.started_at AS startedAt, r.ended_at AS endedAt FROM task_step_runs r JOIN task_steps s ON s.tenant_id = r.tenant_id AND s.id = r.task_step_id JOIN tasks t ON t.tenant_id = s.tenant_id AND t.id = s.task_id WHERE r.tenant_id = ?1 AND t.employee_id IN (${placeholders(employeeIds.length)}) ORDER BY r.started_at`,
      )
      .bind(tenantId, ...employeeIds)
      .all<EmployeeWorkRun>();
    return rows.results;
  }

  async listResults(
    tenantId: string,
    taskIds: string[],
  ): Promise<EmployeeWorkResult[]> {
    if (taskIds.length === 0) return [];
    const rows = await this.database
      .prepare(
        `SELECT r.task_id AS taskId, r.version, r.body, r.status FROM task_results r WHERE r.tenant_id = ?1 AND r.task_id IN (${placeholders(taskIds.length)}) AND r.status IN ('passed', 'delivered') AND ${TASK_RESULT_NO_FAILED_REVIEW_CONDITION} ORDER BY r.version`,
      )
      .bind(tenantId, ...taskIds)
      .all<EmployeeWorkResult>();
    return rows.results;
  }

  async hire(records: EmployeeHireRecord[]): Promise<void> {
    await this.database.batch(
      records.flatMap(
        ({ employee, contract, invoice, organizationId, instruction }) => [
          this.database
            .prepare(
              "INSERT INTO employees (id, tenant_id, occupation_id, name, created_at, photo_key) VALUES (?, ?, ?, ?, ?, ?)",
            )
            .bind(
              employee.id,
              employee.tenantId,
              employee.occupationId,
              employee.name,
              employee.createdAt,
              employee.photoKey,
            ),
          this.contractInsert(contract),
          this.database
            .prepare(
              "INSERT INTO employee_contract_invoices (id, tenant_id, employee_id, amount_yen, status, issued_at) VALUES (?, ?, ?, ?, ?, ?)",
            )
            .bind(
              invoice.id,
              invoice.tenantId,
              invoice.employeeId,
              invoice.amountYen,
              invoice.status,
              invoice.issuedAt,
            ),
          this.database
            .prepare(
              "INSERT INTO employee_organizations (id, tenant_id, employee_id, organization_id) VALUES (?, ?, ?, ?)",
            )
            .bind(
              crypto.randomUUID(),
              employee.tenantId,
              employee.id,
              organizationId,
            ),
          ...(instruction ? [this.instructionInsert(instruction)] : []),
        ],
      ),
    );
  }

  private contractInsert(contract: EmployeeContract) {
    return this.database
      .prepare(
        "INSERT INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(
        contract.id,
        contract.tenantId,
        contract.employeeId,
        contract.monthlySalaryYen,
        contract.startedAt,
        contract.endedAt,
      );
  }

  private instructionInsert(instruction: EmployeeInstruction) {
    return this.database
      .prepare(
        "INSERT INTO employee_instructions (id, tenant_id, employee_id, version, body, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(
        instruction.id,
        instruction.tenantId,
        instruction.employeeId,
        instruction.version,
        instruction.body,
        instruction.createdAt,
      );
  }

  async updateEmployee(employee: Employee): Promise<void> {
    await this.database
      .prepare(
        "UPDATE employees SET name = ?, photo_key = ? WHERE tenant_id = ? AND id = ?",
      )
      .bind(employee.name, employee.photoKey, employee.tenantId, employee.id)
      .run();
  }

  async listInstructions(
    tenantId: string,
    employeeId: string,
  ): Promise<EmployeeInstruction[]> {
    const rows = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, employee_id AS employeeId, version, body, created_at AS createdAt FROM employee_instructions WHERE tenant_id = ? AND employee_id = ? ORDER BY version DESC",
      )
      .bind(tenantId, employeeId)
      .all<EmployeeInstruction>();
    return rows.results;
  }

  async addInstruction(instruction: EmployeeInstruction): Promise<void> {
    await this.instructionInsert(instruction).run();
  }

  async listInvoices(tenantId: string): Promise<EmployeeContractInvoice[]> {
    const rows = await this.database
      .prepare(
        "SELECT id, tenant_id, employee_id, amount_yen, status, issued_at FROM employee_contract_invoices WHERE tenant_id = ?",
      )
      .bind(tenantId)
      .all<{
        id: string;
        tenant_id: string;
        employee_id: string;
        amount_yen: number;
        status: EmployeeContractInvoiceStatus;
        issued_at: string;
      }>();
    return rows.results.map((row) => ({
      id: row.id,
      tenantId: row.tenant_id,
      employeeId: row.employee_id,
      month: employeeContractMonth(new Date(row.issued_at)),
      amountYen: row.amount_yen,
      status: row.status,
      issuedAt: row.issued_at,
    }));
  }

  async endContract(
    tenantId: string,
    contractId: string,
    endedAt: string,
  ): Promise<void> {
    await this.database
      .prepare(
        "UPDATE employee_contracts SET ended_at = ? WHERE tenant_id = ? AND id = ? AND ended_at IS NULL",
      )
      .bind(endedAt, tenantId, contractId)
      .run();
  }

  async listContractsEndedBefore(instant: string): Promise<EmployeeContract[]> {
    const rows = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, employee_id AS employeeId, monthly_salary_yen AS monthlySalaryYen, started_at AS startedAt, ended_at AS endedAt FROM employee_contracts WHERE ended_at IS NOT NULL AND ended_at <= ?",
      )
      .bind(instant)
      .all<EmployeeContract>();
    return rows.results;
  }

  async deleteEmployeeWork(
    tenantId: string,
    employeeId: string,
  ): Promise<void> {
    await this.database.batch(
      EMPLOYEE_WORK_DELETE_STATEMENTS.map((sql) =>
        this.database.prepare(sql).bind(tenantId, employeeId),
      ),
    );
  }
}

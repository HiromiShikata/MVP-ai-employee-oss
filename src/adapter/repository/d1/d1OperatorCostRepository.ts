import type { OperatorSelectableAiModelName } from "../../../domain/entity/employeeAiModel";
import type {
  OperatorAiUsageRow,
  OperatorCostRepository,
  OperatorEmployeeContractRow,
  OperatorTaskRow,
} from "../../../domain/usecase/adapter-interface/repository/operatorCostRepository";

export class D1OperatorCostRepository implements OperatorCostRepository {
  constructor(private readonly database: D1Database) {}

  async listActiveContracts(range: {
    fromIso: string;
    toIso: string;
  }): Promise<OperatorEmployeeContractRow[]> {
    const rows = await this.database
      .prepare(
        "SELECT employees.id AS employeeId, employees.name AS employeeName, tenants.id AS tenantId, tenants.name AS tenantName, occupations.name AS occupationName, employee_contracts.monthly_salary_yen AS monthlySalaryYen, employees.selected_ai_model AS aiModel FROM employee_contracts JOIN employees ON employees.id = employee_contracts.employee_id AND employees.tenant_id = employee_contracts.tenant_id JOIN tenants ON tenants.id = employee_contracts.tenant_id JOIN occupations ON occupations.id = employees.occupation_id WHERE employee_contracts.started_at < ? AND (employee_contracts.ended_at IS NULL OR employee_contracts.ended_at > ?) ORDER BY employee_contracts.started_at, employee_contracts.id",
      )
      .bind(range.toIso, range.fromIso)
      .all<OperatorEmployeeContractRow>();
    return rows.results;
  }

  async listAiUsages(range: {
    fromIso: string;
    toIso: string;
  }): Promise<OperatorAiUsageRow[]> {
    const rows = await this.database
      .prepare(
        `SELECT tasks.employee_id AS employeeId,
                tasks.tenant_id AS tenantId,
                tasks.id AS taskId,
                task_types.name AS taskTypeName,
                tasks.title AS taskTitle,
                tasks.created_at AS createdAt,
                EXISTS (SELECT 1 FROM operator_consultations WHERE operator_consultations.task_id = tasks.id AND operator_consultations.tenant_id = tasks.tenant_id) AS consulted,
                SUM(ai_usages.costYen) AS costYen
         FROM tasks
         JOIN (
           SELECT task_steps.task_id AS taskId,
                  task_steps.tenant_id AS tenantId,
                  task_step_run_ai_usages.cost_yen AS costYen
           FROM task_step_run_ai_usages
           JOIN task_step_runs ON task_step_runs.id = task_step_run_ai_usages.task_step_run_id AND task_step_runs.tenant_id = task_step_run_ai_usages.tenant_id
           JOIN task_steps ON task_steps.id = task_step_runs.task_step_id AND task_steps.tenant_id = task_step_runs.tenant_id
           WHERE task_step_runs.started_at >= ? AND task_step_runs.started_at < ?
           UNION ALL
           SELECT task_planning_ai_usages.task_id AS taskId,
                  task_planning_ai_usages.tenant_id AS tenantId,
                  task_planning_ai_usages.cost_yen AS costYen
           FROM task_planning_ai_usages
           WHERE task_planning_ai_usages.created_at >= ? AND task_planning_ai_usages.created_at < ?
         ) AS ai_usages ON ai_usages.taskId = tasks.id AND ai_usages.tenantId = tasks.tenant_id
         LEFT JOIN task_types ON task_types.id = tasks.task_type_id
         GROUP BY tasks.id`,
      )
      .bind(range.fromIso, range.toIso, range.fromIso, range.toIso)
      .all<Omit<OperatorAiUsageRow, "consulted"> & { consulted: number }>();
    return rows.results.map((row) => ({
      ...row,
      createdAt: new Date(row.createdAt).toISOString(),
      consulted: row.consulted === 1,
    }));
  }

  async findAiUsageTask(taskId: string): Promise<OperatorTaskRow | null> {
    const row = await this.database
      .prepare(
        `SELECT tasks.id AS taskId,
                tenants.name AS tenantName,
                employees.name AS employeeName,
                task_types.name AS taskTypeName,
                tasks.title AS taskTitle,
                tasks.created_at AS createdAt,
                EXISTS (SELECT 1 FROM operator_consultations WHERE operator_consultations.task_id = tasks.id AND operator_consultations.tenant_id = tasks.tenant_id) AS consulted,
                COALESCE((SELECT SUM(costYen) FROM (
                  SELECT task_step_run_ai_usages.cost_yen AS costYen
                  FROM task_step_run_ai_usages
                  JOIN task_step_runs ON task_step_runs.id = task_step_run_ai_usages.task_step_run_id AND task_step_runs.tenant_id = task_step_run_ai_usages.tenant_id
                  JOIN task_steps ON task_steps.id = task_step_runs.task_step_id AND task_steps.tenant_id = task_step_runs.tenant_id
                  WHERE task_steps.task_id = tasks.id AND task_steps.tenant_id = tasks.tenant_id
                  UNION ALL
                  SELECT task_planning_ai_usages.cost_yen AS costYen
                  FROM task_planning_ai_usages
                  WHERE task_planning_ai_usages.task_id = tasks.id AND task_planning_ai_usages.tenant_id = tasks.tenant_id
                )), 0) AS costYen
         FROM tasks
         JOIN tenants ON tenants.id = tasks.tenant_id
         JOIN employees ON employees.id = tasks.employee_id AND employees.tenant_id = tasks.tenant_id
         LEFT JOIN task_types ON task_types.id = tasks.task_type_id
         WHERE tasks.id = ?`,
      )
      .bind(taskId)
      .first<Omit<OperatorTaskRow, "consulted"> & { consulted: number }>();
    if (!row) return null;
    return {
      ...row,
      createdAt: new Date(row.createdAt).toISOString(),
      consulted: row.consulted === 1,
    };
  }

  async updateActiveContractSalary(
    employeeId: string,
    monthlySalaryYen: number,
    nowIso: string,
  ): Promise<boolean> {
    const result = await this.database
      .prepare(
        "UPDATE employee_contracts SET monthly_salary_yen = ? WHERE employee_id = ? AND (ended_at IS NULL OR ended_at > ?)",
      )
      .bind(monthlySalaryYen, employeeId, nowIso)
      .run();
    return result.meta.changes > 0;
  }

  async updateEmployeeAiModel(
    employeeId: string,
    aiModel: OperatorSelectableAiModelName | null,
  ): Promise<boolean> {
    const result = await this.database
      .prepare("UPDATE employees SET selected_ai_model = ? WHERE id = ?")
      .bind(aiModel, employeeId)
      .run();
    return result.meta.changes > 0;
  }

  async findEmployeeSelectedAiModel(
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
}

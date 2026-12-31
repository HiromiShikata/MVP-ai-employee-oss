import type { TaskStepRun } from "../../../domain/entity/taskStepRun";
import type { TaskStepRunRepository } from "../../../domain/usecase/adapter-interface/repository/taskStepRunRepository";

export class D1TaskStepRunRepository implements TaskStepRunRepository {
  constructor(private readonly database: D1Database) {}

  async listByStepIds(
    tenantId: string,
    taskStepIds: string[],
  ): Promise<TaskStepRun[]> {
    const rows = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_step_id AS taskStepId, started_at AS startedAt, ended_at AS endedAt, result FROM task_step_runs WHERE tenant_id = ? AND task_step_id IN (SELECT value FROM json_each(?)) ORDER BY started_at, id",
      )
      .bind(tenantId, JSON.stringify(taskStepIds))
      .all<TaskStepRun>();
    return rows.results;
  }
}

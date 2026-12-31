import type { TaskStep } from "../../../domain/entity/taskStep";
import type { TaskStepRepository } from "../../../domain/usecase/adapter-interface/repository/taskStepRepository";

export class D1TaskStepRepository implements TaskStepRepository {
  constructor(private readonly database: D1Database) {}

  async listByTaskId(tenantId: string, taskId: string): Promise<TaskStep[]> {
    const rows = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_id AS taskId, position, round, instruction FROM task_steps WHERE tenant_id = ? AND task_id = ? ORDER BY position, id",
      )
      .bind(tenantId, taskId)
      .all<TaskStep>();
    return rows.results;
  }
}

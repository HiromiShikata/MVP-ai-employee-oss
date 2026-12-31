import type { TaskResultSource } from "../../../domain/entity/taskResultSource";
import type { TaskResultSourceRepository } from "../../../domain/usecase/adapter-interface/repository/taskResultSourceRepository";

export class D1TaskResultSourceRepository
  implements TaskResultSourceRepository
{
  constructor(private readonly database: D1Database) {}

  async listByTaskResultId(
    tenantId: string,
    taskResultId: string,
  ): Promise<TaskResultSource[]> {
    const rows = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_result_id AS taskResultId, source FROM task_result_sources WHERE tenant_id = ? AND task_result_id = ? ORDER BY id",
      )
      .bind(tenantId, taskResultId)
      .all<TaskResultSource>();
    return rows.results;
  }
}

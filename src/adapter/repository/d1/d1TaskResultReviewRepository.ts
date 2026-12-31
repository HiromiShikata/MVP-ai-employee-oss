import type { TaskResultReview } from "../../../domain/entity/taskResultReview";
import type { TaskResultReviewRepository } from "../../../domain/usecase/adapter-interface/repository/taskResultReviewRepository";

export class D1TaskResultReviewRepository
  implements TaskResultReviewRepository
{
  constructor(private readonly database: D1Database) {}

  async listByTaskResultId(
    tenantId: string,
    taskResultId: string,
  ): Promise<TaskResultReview[]> {
    const rows = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_result_id AS taskResultId, reviewer, status FROM task_result_reviews WHERE tenant_id = ? AND task_result_id = ? ORDER BY id",
      )
      .bind(tenantId, taskResultId)
      .all<TaskResultReview>();
    return rows.results;
  }
}

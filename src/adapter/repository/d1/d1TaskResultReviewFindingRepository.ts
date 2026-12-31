import type { TaskResultReviewFinding } from "../../../domain/entity/taskResultReviewFinding";
import type { TaskResultReviewFindingRepository } from "../../../domain/usecase/adapter-interface/repository/taskResultReviewFindingRepository";

export class D1TaskResultReviewFindingRepository
  implements TaskResultReviewFindingRepository
{
  constructor(private readonly database: D1Database) {}

  async listByTaskResultReviewId(
    tenantId: string,
    taskResultReviewId: string,
  ): Promise<TaskResultReviewFinding[]> {
    const rows = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_result_review_id AS taskResultReviewId, body, line FROM task_result_review_findings WHERE tenant_id = ? AND task_result_review_id = ? ORDER BY line, id",
      )
      .bind(tenantId, taskResultReviewId)
      .all<TaskResultReviewFinding>();
    return rows.results;
  }
}

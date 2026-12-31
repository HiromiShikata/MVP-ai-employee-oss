import {
  TASK_RESULT_ACCEPTED_STATUSES,
  type TaskResult,
} from "../../../domain/entity/taskResult";
import type { TaskResultRepository } from "../../../domain/usecase/adapter-interface/repository/taskResultRepository";
import { TASK_RESULT_NO_FAILED_REVIEW_CONDITION } from "./taskResultPassedOnlyCondition";

const SELECT_TASK_RESULT =
  "SELECT r.id, r.tenant_id AS tenantId, r.task_id AS taskId, r.version, r.body, r.status, r.created_at AS createdAt FROM task_results r WHERE r.tenant_id = ? AND r.task_id = ? AND r.status IN (SELECT value FROM json_each(?)) AND " +
  TASK_RESULT_NO_FAILED_REVIEW_CONDITION;

export class D1TaskResultRepository implements TaskResultRepository {
  constructor(private readonly database: D1Database) {}

  async listByTaskId(tenantId: string, taskId: string): Promise<TaskResult[]> {
    const rows = await this.database
      .prepare(`${SELECT_TASK_RESULT} ORDER BY r.version`)
      .bind(tenantId, taskId, JSON.stringify(TASK_RESULT_ACCEPTED_STATUSES))
      .all<TaskResult>();
    return rows.results;
  }

  async findLatestAcceptedByTaskId(
    tenantId: string,
    taskId: string,
  ): Promise<TaskResult | null> {
    return this.database
      .prepare(`${SELECT_TASK_RESULT} ORDER BY r.version DESC LIMIT 1`)
      .bind(tenantId, taskId, JSON.stringify(TASK_RESULT_ACCEPTED_STATUSES))
      .first<TaskResult>();
  }
}

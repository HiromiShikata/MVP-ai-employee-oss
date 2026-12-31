import type { TaskResultRevisionRequest } from "../../../domain/entity/taskResultRevisionRequest";
import type {
  TaskResultRevisionRequestRepository,
  TaskResultRevisionRequestWithRequester,
} from "../../../domain/usecase/adapter-interface/repository/taskResultRevisionRequestRepository";

export class D1TaskResultRevisionRequestRepository
  implements TaskResultRevisionRequestRepository
{
  constructor(private readonly database: D1Database) {}

  async listByTaskResultId(
    tenantId: string,
    taskResultId: string,
  ): Promise<TaskResultRevisionRequestWithRequester[]> {
    const rows = await this.database
      .prepare(
        "SELECT r.id, r.tenant_id AS tenantId, r.task_result_id AS taskResultId, r.start_line AS startLine, r.end_line AS endLine, r.body, r.requested_by_user_id AS requestedByUserId, r.resolved_task_result_id AS resolvedTaskResultId, r.created_at AS createdAt, COALESCE(u.name, '') AS requesterName FROM task_result_revision_requests r LEFT JOIN users u ON u.tenant_id = r.tenant_id AND u.id = r.requested_by_user_id WHERE r.tenant_id = ? AND r.task_result_id = ? ORDER BY r.created_at, r.start_line, r.id",
      )
      .bind(tenantId, taskResultId)
      .all<TaskResultRevisionRequestWithRequester>();
    return rows.results;
  }

  async create(
    request: TaskResultRevisionRequest,
  ): Promise<TaskResultRevisionRequest> {
    await this.database
      .prepare(
        "INSERT INTO task_result_revision_requests (id, tenant_id, task_result_id, start_line, end_line, body, requested_by_user_id, resolved_task_result_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        request.id,
        request.tenantId,
        request.taskResultId,
        request.startLine,
        request.endLine,
        request.body,
        request.requestedByUserId,
        request.resolvedTaskResultId,
        request.createdAt,
      )
      .run();
    return request;
  }
}

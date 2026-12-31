import type {
  CustomerConsultationInboxEntry,
  CustomerConsultationInboxRepository,
} from "../../../domain/usecase/adapter-interface/repository/customerConsultationInboxRepository";
import { d1OrganizationScope } from "./d1OrganizationScope";

export class D1CustomerConsultationInboxRepository
  implements CustomerConsultationInboxRepository
{
  constructor(private readonly database: D1Database) {}

  async list(criteria: {
    tenantId: string;
    organizationIds: string[] | null;
    limit: number;
    offset: number;
  }): Promise<{ items: CustomerConsultationInboxEntry[]; total: number }> {
    const scope = d1OrganizationScope(
      "t.organization_id",
      criteria.organizationIds,
    );
    const source = `FROM customer_consultations c JOIN tasks t ON t.tenant_id = c.tenant_id AND t.id = c.task_id JOIN employees e ON e.tenant_id = t.tenant_id AND e.id = t.employee_id JOIN occupations o ON o.id = e.occupation_id WHERE c.tenant_id = ? AND (c.answered_at IS NOT NULL OR t.status <> 'canceled')${scope.sql}`;
    const rows = await this.database
      .prepare(
        `SELECT c.id, t.id AS taskId, t.title AS taskTitle, c.question, e.name AS employeeName, o.name AS occupationName, e.id AS employeeId, e.photo_key AS employeePhotoKey, c.answered_at AS answeredAt, c.created_at AS createdAt, t.estimated_finish_at AS expectedFinishAt, t.estimated_minutes AS estimatedMinutes, t.started_at AS startedAt ${source} ORDER BY c.answered_at IS NOT NULL, CASE WHEN c.answered_at IS NULL THEN c.created_at END, c.answered_at DESC, c.id LIMIT ? OFFSET ?`,
      )
      .bind(criteria.tenantId, ...scope.binds, criteria.limit, criteria.offset)
      .all<CustomerConsultationInboxEntry>();
    const total = await this.database
      .prepare(`SELECT COUNT(*) AS total ${source}`)
      .bind(criteria.tenantId, ...scope.binds)
      .first<{ total: number }>();
    return { items: rows.results, total: total?.total ?? 0 };
  }
}

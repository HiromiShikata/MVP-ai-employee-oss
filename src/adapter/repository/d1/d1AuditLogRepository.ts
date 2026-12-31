import type { AuditLog, AuditLogQuery } from "../../../domain/entity/auditLog";
import type { AuditLogRepository } from "../../../domain/usecase/adapter-interface/repository/auditLogRepository";

type Row = {
  id: string;
  tenant_id: string;
  user_id: string | null;
  action: AuditLog["operation"];
  entity_type: AuditLog["objectType"];
  entity_id: string | null;
  created_at: string;
};

const toAuditLog = (row: Row): AuditLog => ({
  id: row.id,
  tenantId: row.tenant_id,
  actorUserId: row.user_id,
  operation: row.action,
  objectType: row.entity_type,
  objectId: row.entity_id,
  outcome: "succeeded",
  occurredAt: row.created_at,
});

export class D1AuditLogRepository implements AuditLogRepository {
  constructor(private readonly database: D1Database) {}
  async append(log: AuditLog): Promise<void> {
    if (log.tenantId === null) return;
    await this.database
      .prepare(
        "INSERT INTO audit_logs (id, tenant_id, user_id, action, entity_type, entity_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        log.id,
        log.tenantId,
        log.actorUserId,
        log.operation,
        log.objectType,
        log.objectId,
        log.occurredAt,
      )
      .run();
  }
  async list(
    query: AuditLogQuery,
  ): Promise<{ items: AuditLog[]; total: number }> {
    const conditions = [
      "tenant_id = ?",
      "created_at >= ?",
      "created_at <= ?",
      "action != 'session.create'",
    ];
    const values: (string | number)[] = [
      query.tenantId,
      query.fromUtc,
      query.toUtc,
    ];
    if (query.userId) {
      conditions.push("user_id = ?");
      values.push(query.userId);
    }
    if (query.operation) {
      conditions.push("action = ?");
      values.push(query.operation);
    }
    const where = conditions.join(" AND ");
    const total = await this.database
      .prepare(`SELECT COUNT(*) AS total FROM audit_logs WHERE ${where}`)
      .bind(...values)
      .first<{ total: number }>();
    const rows = await this.database
      .prepare(
        `SELECT * FROM audit_logs WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
      )
      .bind(...values, query.limit, query.offset)
      .all<Row>();
    return { items: rows.results.map(toAuditLog), total: total?.total ?? 0 };
  }
}

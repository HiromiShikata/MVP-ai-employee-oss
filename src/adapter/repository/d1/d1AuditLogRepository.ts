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
  actor_name: string | null;
};

const toAuditLog = (row: Row): AuditLog & { actorName: string | null } => ({
  id: row.id,
  tenantId: row.tenant_id,
  actorUserId: row.user_id,
  operation: row.action,
  objectType: row.entity_type,
  objectId: row.entity_id,
  outcome: "succeeded",
  occurredAt: row.created_at,
  actorName: row.actor_name,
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
  async list(query: AuditLogQuery): Promise<{
    items: (AuditLog & { actorName: string | null })[];
    total: number;
  }> {
    const conditions = [
      "audit_logs.tenant_id = ?",
      "audit_logs.created_at >= ?",
      "audit_logs.created_at <= ?",
      "audit_logs.action != 'session.create'",
    ];
    const values: (string | number)[] = [
      query.tenantId,
      query.fromUtc,
      query.toUtc,
    ];
    if (query.userId) {
      conditions.push("audit_logs.user_id = ?");
      values.push(query.userId);
    }
    if (query.operation) {
      conditions.push("audit_logs.action = ?");
      values.push(query.operation);
    }
    const where = conditions.join(" AND ");
    const total = await this.database
      .prepare(`SELECT COUNT(*) AS total FROM audit_logs WHERE ${where}`)
      .bind(...values)
      .first<{ total: number }>();
    const rows = await this.database
      .prepare(
        `SELECT audit_logs.*, users.name AS actor_name FROM audit_logs LEFT JOIN users ON users.id = audit_logs.user_id AND users.tenant_id = audit_logs.tenant_id WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
      )
      .bind(...values, query.limit, query.offset)
      .all<Row>();
    return { items: rows.results.map(toAuditLog), total: total?.total ?? 0 };
  }

  async listActors(tenantId: string): Promise<{ id: string; name: string }[]> {
    const rows = await this.database
      .prepare(
        "SELECT DISTINCT users.id, users.name FROM audit_logs JOIN users ON users.id = audit_logs.user_id AND users.tenant_id = audit_logs.tenant_id WHERE audit_logs.tenant_id = ? AND audit_logs.action != 'session.create' ORDER BY users.id",
      )
      .bind(tenantId)
      .all<{ id: string; name: string }>();
    return rows.results;
  }
}

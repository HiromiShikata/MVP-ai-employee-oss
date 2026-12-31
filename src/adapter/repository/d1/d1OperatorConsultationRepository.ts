import type {
  OperatorConsultationDetail,
  OperatorConsultationSummary,
  OperatorConsultationThreadMessage,
} from "../../../domain/entity/operatorConsultationView";
import type { OperatorConsultationRepository } from "../../../domain/usecase/adapter-interface/repository/operatorConsultationRepository";

type SummaryRow = OperatorConsultationSummary & { status: "open" | "answered" };

const SUMMARY_SELECT =
  "SELECT operator_consultations.id AS id, tenants.name AS tenantName, COALESCE(occupations.name, '') AS occupationName, COALESCE(tasks.title, '') AS taskTitle, operator_consultations.reason AS reason, operator_consultations.created_at AS createdAt, operator_consultations.status AS status FROM operator_consultations JOIN tenants ON tenants.id = operator_consultations.tenant_id LEFT JOIN tasks ON tasks.id = operator_consultations.task_id AND tasks.tenant_id = operator_consultations.tenant_id LEFT JOIN employees ON employees.id = tasks.employee_id AND employees.tenant_id = tasks.tenant_id LEFT JOIN occupations ON occupations.id = employees.occupation_id";

function summaryOf(row: SummaryRow): OperatorConsultationSummary {
  return {
    id: row.id,
    tenantName: row.tenantName,
    occupationName: row.occupationName,
    taskTitle: row.taskTitle,
    reason: row.reason,
    createdAt: row.createdAt,
  };
}

export class D1OperatorConsultationRepository
  implements OperatorConsultationRepository
{
  constructor(private readonly database: D1Database) {}

  async listWaiting(): Promise<OperatorConsultationSummary[]> {
    const rows = await this.database
      .prepare(
        `${SUMMARY_SELECT} WHERE operator_consultations.status = 'open' ORDER BY operator_consultations.created_at, operator_consultations.id`,
      )
      .all<SummaryRow>();
    return rows.results.map(summaryOf);
  }

  async findDetail(id: string): Promise<OperatorConsultationDetail | null> {
    const row = await this.database
      .prepare(`${SUMMARY_SELECT} WHERE operator_consultations.id = ?`)
      .bind(id)
      .first<SummaryRow & { status: OperatorConsultationDetail["status"] }>();
    if (!row) return null;
    const messages = await this.database
      .prepare(
        "SELECT id, author, body, created_at AS createdAt FROM operator_consultation_messages WHERE operator_consultation_id = ? ORDER BY created_at, id",
      )
      .bind(id)
      .all<OperatorConsultationThreadMessage>();
    return {
      ...summaryOf(row),
      status: row.status,
      messages: messages.results,
    };
  }

  async appendOperatorMessage(
    consultationId: string,
    message: { id: string; body: string; createdAt: string },
  ): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO operator_consultation_messages (id, tenant_id, operator_consultation_id, body, created_at, author) SELECT ?, tenant_id, id, ?, ?, 'operator' FROM operator_consultations WHERE id = ?",
      )
      .bind(message.id, message.body, message.createdAt, consultationId)
      .run();
  }
}

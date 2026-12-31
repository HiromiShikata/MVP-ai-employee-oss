import type {
  CustomerConsultation,
  CustomerConsultationAnswer,
} from "../../../domain/entity/customerConsultation";
import type { CustomerConsultationOption } from "../../../domain/entity/customerConsultationOption";
import type {
  CustomerConsultationDetail,
  CustomerConsultationRepository,
} from "../../../domain/usecase/adapter-interface/repository/customerConsultationRepository";

type ConsultationRow = {
  id: string;
  tenantId: string;
  taskId: string;
  question: string;
  createdAt: string;
  answerKind: "option" | "text" | null;
  answerOptionId: string | null;
  answerText: string | null;
  answeredAt: string | null;
};

function answerOf(row: ConsultationRow): CustomerConsultationAnswer | null {
  if (row.answeredAt === null) return null;
  if (row.answerKind === "option" && row.answerOptionId !== null) {
    return {
      kind: "option",
      optionId: row.answerOptionId,
      answeredAt: row.answeredAt,
    };
  }
  if (row.answerKind === "text" && row.answerText !== null) {
    return { kind: "text", text: row.answerText, answeredAt: row.answeredAt };
  }
  throw new Error(`customer consultation ${row.id} has an incomplete answer`);
}

export class D1CustomerConsultationRepository
  implements CustomerConsultationRepository
{
  constructor(private readonly database: D1Database) {}

  async countOpen({
    tenantId,
    organizationIds,
  }: {
    tenantId: string;
    organizationIds: string[] | null;
  }): Promise<number> {
    if (organizationIds !== null && organizationIds.length === 0) return 0;
    const scope =
      organizationIds === null
        ? ""
        : ` AND t.organization_id IN (${organizationIds.map(() => "?").join(", ")})`;
    const row = await this.database
      .prepare(
        `SELECT COUNT(*) AS count FROM customer_consultations c JOIN tasks t ON t.tenant_id = c.tenant_id AND t.id = c.task_id WHERE c.tenant_id = ? AND c.answered_at IS NULL AND t.status <> 'canceled'${scope}`,
      )
      .bind(tenantId, ...(organizationIds ?? []))
      .first<{ count: number }>();
    return row?.count ?? 0;
  }

  async findById(
    tenantId: string,
    id: string,
  ): Promise<CustomerConsultationDetail | null> {
    const row = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, task_id AS taskId, question, created_at AS createdAt, answer_kind AS answerKind, answer_option_id AS answerOptionId, answer_text AS answerText, answered_at AS answeredAt FROM customer_consultations WHERE tenant_id = ? AND id = ?",
      )
      .bind(tenantId, id)
      .first<ConsultationRow>();
    if (!row) return null;
    const options = await this.database
      .prepare(
        "SELECT id, tenant_id AS tenantId, customer_consultation_id AS customerConsultationId, label, effect FROM customer_consultation_options WHERE tenant_id = ? AND customer_consultation_id = ?",
      )
      .bind(tenantId, id)
      .all<CustomerConsultationOption>();
    const consultation: CustomerConsultation = {
      id: row.id,
      tenantId: row.tenantId,
      taskId: row.taskId,
      question: row.question,
      answer: answerOf(row),
      createdAt: row.createdAt,
    };
    return { consultation, options: options.results };
  }

  async recordAnswerIfUnanswered(
    tenantId: string,
    id: string,
    answer: CustomerConsultationAnswer,
  ): Promise<boolean> {
    const result = await this.database
      .prepare(
        "UPDATE customer_consultations SET answer_kind = ?, answer_option_id = ?, answer_text = ?, answered_at = ? WHERE tenant_id = ? AND id = ? AND answered_at IS NULL",
      )
      .bind(
        answer.kind,
        answer.kind === "option" ? answer.optionId : null,
        answer.kind === "text" ? answer.text : null,
        answer.answeredAt,
        tenantId,
        id,
      )
      .run();
    return (result.meta?.changes ?? 0) === 1;
  }
}

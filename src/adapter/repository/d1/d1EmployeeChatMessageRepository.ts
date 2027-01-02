import type { EmployeeChatMessage } from "../../../domain/entity/employeeChatMessage";
import type { EmployeeChatMessageRepository } from "../../../domain/usecase/adapter-interface/repository/employeeChatMessageRepository";

const SELECT_MESSAGE = `SELECT id, tenant_id AS tenantId, employee_chat_id AS employeeChatId, sender_kind AS senderKind,
  external_service_id AS externalServiceId, external_message_id AS externalMessageId, external_thread_id AS externalThreadId,
  external_sender_id AS externalSenderId, sender_user_id AS senderUserId, body, task_id AS taskId, created_at AS createdAt
  FROM employee_chat_messages`;

export class D1EmployeeChatMessageRepository
  implements EmployeeChatMessageRepository
{
  constructor(private readonly database: D1Database) {}

  async claimForResponse(
    message: EmployeeChatMessage,
    now: string,
    claimUntil: string,
  ): Promise<"claimed" | "completed" | "in_progress"> {
    const result = await this.database
      .prepare(
        `INSERT INTO employee_chat_messages (id, tenant_id, employee_chat_id, sender_kind, external_service_id, external_message_id, external_thread_id, external_sender_id, sender_user_id, body, task_id, created_at, response_status, response_claimed_until)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'processing', ?)
         ON CONFLICT(employee_chat_id, external_message_id) DO UPDATE SET response_status = 'processing', response_claimed_until = ?
         WHERE employee_chat_messages.response_status != 'completed' AND (employee_chat_messages.response_status = 'pending' OR employee_chat_messages.response_claimed_until <= ?)`,
      )
      .bind(
        message.id,
        message.tenantId,
        message.employeeChatId,
        message.senderKind,
        message.externalServiceId,
        message.externalMessageId,
        message.externalThreadId,
        message.externalSenderId,
        message.senderUserId,
        message.body,
        message.taskId,
        message.createdAt,
        claimUntil,
        claimUntil,
        now,
      )
      .run();
    if (result.meta.changes === 1) return "claimed";
    const row = await this.database
      .prepare(
        "SELECT response_status AS status FROM employee_chat_messages WHERE tenant_id = ? AND employee_chat_id = ? AND external_message_id = ?",
      )
      .bind(message.tenantId, message.employeeChatId, message.externalMessageId)
      .first<{ status: "pending" | "processing" | "completed" }>();
    return row?.status === "completed" ? "completed" : "in_progress";
  }

  async releaseResponseClaim(
    tenantId: string,
    messageId: string,
  ): Promise<void> {
    await this.database
      .prepare(
        "UPDATE employee_chat_messages SET response_status = 'pending', response_claimed_until = NULL WHERE tenant_id = ? AND id = ? AND response_status = 'processing'",
      )
      .bind(tenantId, messageId)
      .run();
  }

  async completeResponse(tenantId: string, messageId: string): Promise<void> {
    await this.database
      .prepare(
        "UPDATE employee_chat_messages SET response_status = 'completed', response_claimed_until = NULL WHERE tenant_id = ? AND id = ? AND response_status = 'processing'",
      )
      .bind(tenantId, messageId)
      .run();
  }

  async listByChat(
    tenantId: string,
    chatId: string,
    limit: number,
  ): Promise<EmployeeChatMessage[]> {
    const rows = await this.database
      .prepare(
        `SELECT * FROM (${SELECT_MESSAGE} WHERE tenant_id = ? AND employee_chat_id = ? ORDER BY created_at DESC, id DESC LIMIT ?) ORDER BY createdAt, id`,
      )
      .bind(tenantId, chatId, limit)
      .all<EmployeeChatMessage>();
    return rows.results;
  }

  async findById(
    tenantId: string,
    messageId: string,
  ): Promise<EmployeeChatMessage | null> {
    return this.database
      .prepare(`${SELECT_MESSAGE} WHERE tenant_id = ? AND id = ?`)
      .bind(tenantId, messageId)
      .first<EmployeeChatMessage>();
  }

  async findByExternalMessageId(
    tenantId: string,
    chatId: string,
    externalMessageId: string,
  ): Promise<EmployeeChatMessage | null> {
    return this.database
      .prepare(
        `${SELECT_MESSAGE} WHERE tenant_id = ? AND employee_chat_id = ? AND external_message_id = ?`,
      )
      .bind(tenantId, chatId, externalMessageId)
      .first<EmployeeChatMessage>();
  }

  async listEmployeeExternalMessageIds(
    tenantId: string,
    chatId: string,
  ): Promise<string[]> {
    const rows = await this.database
      .prepare(
        "SELECT external_message_id AS id FROM employee_chat_messages WHERE tenant_id = ? AND employee_chat_id = ? AND sender_kind = 'employee' AND external_message_id IS NOT NULL ORDER BY created_at DESC LIMIT 500",
      )
      .bind(tenantId, chatId)
      .all<{ id: string }>();
    return rows.results.map((row) => row.id);
  }

  async insert(message: EmployeeChatMessage): Promise<boolean> {
    const result = await this.database
      .prepare(
        "INSERT OR IGNORE INTO employee_chat_messages (id, tenant_id, employee_chat_id, sender_kind, external_service_id, external_message_id, external_thread_id, external_sender_id, sender_user_id, body, task_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        message.id,
        message.tenantId,
        message.employeeChatId,
        message.senderKind,
        message.externalServiceId,
        message.externalMessageId,
        message.externalThreadId,
        message.externalSenderId,
        message.senderUserId,
        message.body,
        message.taskId,
        message.createdAt,
      )
      .run();
    return result.meta.changes === 1;
  }

  async setTaskId(
    tenantId: string,
    messageId: string,
    taskId: string,
  ): Promise<void> {
    await this.database
      .prepare(
        "UPDATE employee_chat_messages SET task_id = ? WHERE tenant_id = ? AND id = ?",
      )
      .bind(taskId, tenantId, messageId)
      .run();
  }
}

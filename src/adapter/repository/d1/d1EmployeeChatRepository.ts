import type { EmployeeChat } from "../../../domain/entity/employeeChat";
import type { EmployeeChatRepository } from "../../../domain/usecase/adapter-interface/repository/employeeChatRepository";

type ChatRow = {
  id: string;
  tenantId: string;
  employeeId: string;
  organizationId: string;
  title: string;
  externalChannelId: string | null;
  directUserId: string | null;
  createdAt: string;
};

const SELECT_CHAT =
  "SELECT id, tenant_id AS tenantId, employee_id AS employeeId, organization_id AS organizationId, title, external_channel_id AS externalChannelId, direct_user_id AS directUserId, created_at AS createdAt FROM employee_chats";

export class D1EmployeeChatRepository implements EmployeeChatRepository {
  constructor(private readonly database: D1Database) {}

  async findById(
    tenantId: string,
    chatId: string,
  ): Promise<EmployeeChat | null> {
    return this.database
      .prepare(`${SELECT_CHAT} WHERE tenant_id = ? AND id = ?`)
      .bind(tenantId, chatId)
      .first<ChatRow>();
  }

  async findByExternalChannel(
    tenantId: string,
    externalChannelId: string,
    employeeId?: string,
  ): Promise<EmployeeChat | null> {
    return this.database
      .prepare(
        `${SELECT_CHAT} WHERE tenant_id = ? AND external_channel_id = ?${employeeId === undefined ? "" : " AND employee_id = ?"}`,
      )
      .bind(
        ...(employeeId === undefined
          ? [tenantId, externalChannelId]
          : [tenantId, externalChannelId, employeeId]),
      )
      .first<ChatRow>();
  }

  async listDirectByEmployee(
    tenantId: string,
    employeeId: string,
  ): Promise<EmployeeChat[]> {
    const rows = await this.database
      .prepare(
        `${SELECT_CHAT} WHERE tenant_id = ? AND employee_id = ? AND direct_user_id IS NOT NULL AND external_channel_id IS NOT NULL`,
      )
      .bind(tenantId, employeeId)
      .all<ChatRow>();
    return rows.results;
  }

  async listByEmployee(
    tenantId: string,
    employeeId: string,
  ): Promise<EmployeeChat[]> {
    const rows = await this.database
      .prepare(
        `${SELECT_CHAT} WHERE tenant_id = ? AND employee_id = ? ORDER BY created_at, id LIMIT 200`,
      )
      .bind(tenantId, employeeId)
      .all<ChatRow>();
    return rows.results;
  }

  async listByTenant(tenantId: string): Promise<EmployeeChat[]> {
    const rows = await this.database
      .prepare(
        `${SELECT_CHAT} WHERE tenant_id = ? ORDER BY created_at DESC, id DESC LIMIT 200`,
      )
      .bind(tenantId)
      .all<ChatRow>();
    return rows.results;
  }

  async findDirect(
    tenantId: string,
    employeeId: string,
    userId: string,
  ): Promise<EmployeeChat | null> {
    return this.database
      .prepare(
        `${SELECT_CHAT} WHERE tenant_id = ? AND employee_id = ? AND direct_user_id = ?`,
      )
      .bind(tenantId, employeeId, userId)
      .first<ChatRow>();
  }

  async setExternalChannel(
    tenantId: string,
    chatId: string,
    externalChannelId: string,
  ): Promise<void> {
    await this.database
      .prepare(
        "UPDATE employee_chats SET external_channel_id = ? WHERE tenant_id = ? AND id = ?",
      )
      .bind(externalChannelId, tenantId, chatId)
      .run();
  }

  async create(chat: EmployeeChat): Promise<boolean> {
    const result = await this.database
      .prepare(
        "INSERT OR IGNORE INTO employee_chats (id, tenant_id, employee_id, organization_id, title, external_channel_id, direct_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        chat.id,
        chat.tenantId,
        chat.employeeId,
        chat.organizationId,
        chat.title,
        chat.externalChannelId,
        chat.directUserId,
        chat.createdAt,
      )
      .run();
    return result.meta.changes === 1;
  }
}

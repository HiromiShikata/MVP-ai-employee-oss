import type {
  TaskContext,
  TaskContextMessage,
  TaskContextRepository,
  TaskNeighbor,
} from "../../../domain/usecase/adapter-interface/repository/taskContextRepository";
import { d1OrganizationScope } from "./d1OrganizationScope";

type AnchorTask = {
  id: string;
  employeeId: string;
  createdAt: string;
  sourceMessageId: string | null;
};

type AnchorMessage = { id: string; chatId: string; createdAt: string };

const MESSAGES_AROUND = 3;

const SELECT_MESSAGE =
  "SELECT m.id, COALESCE(u.name, e.name) AS authorName, m.body, m.created_at AS createdAt FROM employee_chat_messages m JOIN employee_chats c ON c.tenant_id = m.tenant_id AND c.id = m.employee_chat_id JOIN employees e ON e.tenant_id = c.tenant_id AND e.id = c.employee_id LEFT JOIN users u ON u.tenant_id = m.tenant_id AND u.id = m.sender_user_id WHERE m.tenant_id = ? AND m.employee_chat_id = ?";

export class D1TaskContextRepository implements TaskContextRepository {
  constructor(private readonly database: D1Database) {}

  async find(criteria: {
    tenantId: string;
    taskId: string;
    organizationIds: string[] | null;
    viewerUserId: string;
    includeMessages: boolean;
  }): Promise<TaskContext | null> {
    const scope = d1OrganizationScope(
      "organization_id",
      criteria.organizationIds,
    );
    const task = await this.database
      .prepare(
        `SELECT id, employee_id AS employeeId, created_at AS createdAt, source_chat_message_id AS sourceMessageId FROM tasks WHERE tenant_id = ? AND id = ?${scope.sql}`,
      )
      .bind(criteria.tenantId, criteria.taskId, ...scope.binds)
      .first<AnchorTask>();
    if (!task) return null;
    const neighbor = (comparison: "<" | ">", order: "ASC" | "DESC") =>
      this.database
        .prepare(
          `SELECT id, title, status FROM tasks WHERE tenant_id = ? AND employee_id = ?${scope.sql} AND (created_at, id) ${comparison} (?, ?) ORDER BY created_at ${order}, id ${order} LIMIT 1`,
        )
        .bind(
          criteria.tenantId,
          task.employeeId,
          ...scope.binds,
          task.createdAt,
          task.id,
        )
        .first<TaskNeighbor>();
    const [previous, next, messages] = await Promise.all([
      neighbor("<", "DESC"),
      neighbor(">", "ASC"),
      criteria.includeMessages
        ? this.messagesAround(
            criteria.tenantId,
            task,
            criteria.organizationIds,
            criteria.viewerUserId,
          )
        : Promise.resolve([]),
    ]);
    return { previous, next, messages };
  }

  private async messagesAround(
    tenantId: string,
    task: AnchorTask,
    organizationIds: string[] | null,
    viewerUserId: string,
  ): Promise<TaskContextMessage[]> {
    const scope = d1OrganizationScope("c.organization_id", organizationIds);
    const anchor = await this.database
      .prepare(
        `SELECT m.id, m.employee_chat_id AS chatId, m.created_at AS createdAt FROM employee_chat_messages m JOIN employee_chats c ON c.tenant_id = m.tenant_id AND c.id = m.employee_chat_id WHERE m.tenant_id = ? AND (m.id = ? OR m.task_id = ?)${scope.sql} AND (c.direct_user_id IS NULL OR c.direct_user_id = ?) ORDER BY m.created_at, m.id LIMIT 1`,
      )
      .bind(
        tenantId,
        task.sourceMessageId,
        task.id,
        ...scope.binds,
        viewerUserId,
      )
      .first<AnchorMessage>();
    if (!anchor) return [];
    const around = async (
      comparison: "<" | ">=",
      order: "ASC" | "DESC",
      limit: number,
    ) => {
      const rows = await this.database
        .prepare(
          `${SELECT_MESSAGE} AND (m.created_at, m.id) ${comparison} (?, ?) AND (c.direct_user_id IS NULL OR c.direct_user_id = ?) ORDER BY m.created_at ${order}, m.id ${order} LIMIT ?`,
        )
        .bind(
          tenantId,
          anchor.chatId,
          anchor.createdAt,
          anchor.id,
          viewerUserId,
          limit,
        )
        .all<TaskContextMessage>();
      return rows.results;
    };
    const before = await around("<", "DESC", MESSAGES_AROUND);
    const from = await around(">=", "ASC", MESSAGES_AROUND + 1);
    return [...before.reverse(), ...from];
  }
}

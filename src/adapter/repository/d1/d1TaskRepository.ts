import type {
  Task,
  TaskDisplay,
  TaskSchedule,
  TaskStatus,
  TaskWithDisplay,
} from "../../../domain/entity/task";
import type {
  TaskListQuery,
  TaskRepository,
} from "../../../domain/usecase/adapter-interface/repository/taskRepository";

type TaskRow = Task & TaskDisplay;

const SELECT_TASK =
  "SELECT t.id, t.tenant_id AS tenantId, t.employee_id AS employeeId, t.organization_id AS organizationId, t.task_type_id AS taskTypeId, t.title, t.body, t.status, t.held_reason AS heldReason, t.position, t.source_chat_message_id AS sourceEmployeeChatMessageId, t.created_at AS createdAt, t.estimated_minutes AS estimatedMinutes, t.estimated_finish_at AS estimatedFinishAt, t.started_at AS startedAt, e.name AS employeeName, o.name AS occupationName, e.photo_key AS employeePhotoKey, g.name AS organizationName, CASE WHEN t.status = 'canceled' THEN NULL ELSE (SELECT c.id FROM customer_consultations c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.answered_at IS NULL ORDER BY c.created_at, c.id LIMIT 1) END AS openCustomerConsultationId FROM tasks t JOIN employees e ON e.tenant_id = t.tenant_id AND e.id = t.employee_id JOIN occupations o ON o.id = e.occupation_id JOIN organizations g ON g.tenant_id = t.tenant_id AND g.id = t.organization_id";

export class D1TaskRepository implements TaskRepository {
  constructor(private readonly database: D1Database) {}

  async findById(
    tenantId: string,
    id: string,
  ): Promise<TaskWithDisplay | null> {
    const row = await this.database
      .prepare(`${SELECT_TASK} WHERE t.tenant_id = ? AND t.id = ?`)
      .bind(tenantId, id)
      .first<TaskRow>();
    return row;
  }

  async findBySourceChatMessageId(
    tenantId: string,
    sourceEmployeeChatMessageId: string,
  ): Promise<TaskWithDisplay | null> {
    const row = await this.database
      .prepare(
        `${SELECT_TASK} WHERE t.tenant_id = ? AND t.source_chat_message_id = ?`,
      )
      .bind(tenantId, sourceEmployeeChatMessageId)
      .first<TaskRow>();
    return row;
  }

  async list(
    query: TaskListQuery,
  ): Promise<{ items: TaskWithDisplay[]; total: number }> {
    const scope =
      query.organizationIds === null
        ? { sql: "", binds: [] as string[] }
        : query.organizationIds.length === 0
          ? { sql: " AND 0", binds: [] as string[] }
          : {
              sql: ` AND t.organization_id IN (${query.organizationIds.map(() => "?").join(", ")})`,
              binds: query.organizationIds,
            };
    const items = await this.database
      .prepare(
        `${SELECT_TASK} WHERE t.tenant_id = ?${scope.sql} ORDER BY CASE t.status WHEN 'working' THEN 0 WHEN 'waiting' THEN 1 WHEN 'held' THEN 2 ELSE 3 END, t.position, t.created_at, t.id LIMIT ? OFFSET ?`,
      )
      .bind(query.tenantId, ...scope.binds, query.limit, query.offset)
      .all<TaskRow>();
    const total = await this.database
      .prepare(
        `SELECT COUNT(*) AS total FROM tasks t WHERE t.tenant_id = ?${scope.sql}`,
      )
      .bind(query.tenantId, ...scope.binds)
      .first<{ total: number }>();
    return { items: items.results, total: total?.total ?? 0 };
  }

  async maximumOpenPosition(
    tenantId: string,
    employeeId: string,
  ): Promise<number | null> {
    const row = await this.database
      .prepare(
        "SELECT MAX(position) AS value FROM tasks WHERE tenant_id = ? AND employee_id = ? AND status IN ('waiting','working','held')",
      )
      .bind(tenantId, employeeId)
      .first<{ value: number | null }>();
    return row?.value ?? null;
  }

  async minimumWaitingPosition(
    tenantId: string,
    employeeId: string,
  ): Promise<number | null> {
    const row = await this.database
      .prepare(
        "SELECT MIN(position) AS value FROM tasks WHERE tenant_id = ? AND employee_id = ? AND status = 'waiting'",
      )
      .bind(tenantId, employeeId)
      .first<{ value: number | null }>();
    return row?.value ?? null;
  }

  async openQueue(tenantId: string, employeeId: string) {
    const rows = await this.database
      .prepare(
        `${SELECT_TASK} WHERE t.tenant_id = ? AND t.employee_id = ? AND t.status IN ('waiting','working','held') ORDER BY CASE t.status WHEN 'working' THEN 0 WHEN 'waiting' THEN 1 WHEN 'held' THEN 2 ELSE 3 END, t.position ASC`,
      )
      .bind(tenantId, employeeId)
      .all<TaskRow>();
    return rows.results as (Task & TaskSchedule)[];
  }

  async saveSchedules(
    tenantId: string,
    schedules: Array<
      { taskId: string } & Pick<
        TaskSchedule,
        "estimatedMinutes" | "estimatedFinishAt"
      >
    >,
  ): Promise<void> {
    if (schedules.length === 0) return;

    await this.database.batch(
      schedules.map((schedule) =>
        this.database
          .prepare(
            "UPDATE tasks SET estimated_minutes = ?, estimated_finish_at = ? WHERE tenant_id = ? AND id = ?",
          )
          .bind(
            schedule.estimatedMinutes,
            schedule.estimatedFinishAt,
            tenantId,
            schedule.taskId,
          ),
      ),
    );
  }

  async taskTypeStandardMinutes(taskTypeId: string): Promise<number | null> {
    const row = await this.database
      .prepare("SELECT standard_minutes AS value FROM task_types WHERE id = ?")
      .bind(taskTypeId)
      .first<{ value: number | null }>();
    return row?.value ?? null;
  }

  async create(task: Task): Promise<Task> {
    if (task.sourceEmployeeChatMessageId != null) {
      const existing = await this.findBySourceChatMessageId(
        task.tenantId,
        task.sourceEmployeeChatMessageId,
      );
      if (existing) return existing;
    }
    await this.database
      .prepare(
        "INSERT INTO tasks (id, tenant_id, employee_id, organization_id, task_type_id, title, body, status, held_reason, position, created_at, source_chat_message_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        task.id,
        task.tenantId,
        task.employeeId,
        task.organizationId,
        task.taskTypeId,
        task.title,
        task.body,
        task.status,
        task.heldReason,
        task.position,
        task.createdAt,
        task.sourceEmployeeChatMessageId,
      )
      .run();
    return task;
  }

  async update(task: Task, expectedStatus: TaskStatus): Promise<boolean> {
    const result = await this.database
      .prepare(
        "UPDATE tasks SET status = ?, held_reason = ?, position = ? WHERE tenant_id = ? AND id = ? AND status = ?",
      )
      .bind(
        task.status,
        task.heldReason,
        task.position,
        task.tenantId,
        task.id,
        expectedStatus,
      )
      .run();
    return result.meta.changes === 1;
  }
}

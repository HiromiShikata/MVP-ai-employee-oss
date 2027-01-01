import { TASK_RESULT_ACCEPTED_STATUSES } from "../../../domain/entity/taskResult";
import type {
  TaskSearchCriteria,
  TaskSearchHit,
  TaskSearchMatchedField,
  TaskSearchRepository,
} from "../../../domain/usecase/adapter-interface/repository/taskSearchRepository";
import { d1OrganizationScope } from "./d1OrganizationScope";
import { TASK_RESULT_NO_FAILED_REVIEW_CONDITION } from "./taskResultPassedOnlyCondition";

type TaskSearchRow = Omit<TaskSearchHit, "matchedIn" | "snippet"> & {
  matchedTitle: string | null;
  matchedBody: string | null;
  matchedResult: string | null;
  matchedMessage: string | null;
};

const SNIPPET_LEAD = 20;
const SNIPPET_LENGTH = 80;

function snippetOf(text: string, query: string): string {
  const found = text.toLowerCase().indexOf(query.toLowerCase());
  const start = Math.max(0, found - SNIPPET_LEAD);
  return `${start > 0 ? "…" : ""}${text.slice(start, start + SNIPPET_LENGTH)}`;
}

function hitOf(row: TaskSearchRow, query: string): TaskSearchHit {
  const { matchedTitle, matchedBody, matchedResult, matchedMessage, ...task } =
    row;
  const candidates: [TaskSearchMatchedField, string | null][] = [
    ["title", matchedTitle],
    ["body", matchedBody],
    ["result", matchedResult],
    ["message", matchedMessage],
  ];
  for (const [matchedIn, text] of candidates) {
    if (text !== null) {
      return { ...task, matchedIn, snippet: snippetOf(text, query) };
    }
  }
  throw new Error(`task ${row.taskId} matched no searched field`);
}

export class D1TaskSearchRepository implements TaskSearchRepository {
  constructor(private readonly database: D1Database) {}

  async search(
    criteria: TaskSearchCriteria,
  ): Promise<{ items: TaskSearchHit[]; total: number }> {
    const scope = d1OrganizationScope(
      "t.organization_id",
      criteria.organizationIds,
    );
    const messageScope = d1OrganizationScope(
      "c.organization_id",
      criteria.includeMessages ? criteria.organizationIds : null,
    );
    const directMessageScope =
      " AND (c.direct_user_id IS NULL OR c.direct_user_id = ?)";
    const message = criteria.includeMessages
      ? `(SELECT m.body FROM employee_chat_messages m JOIN employee_chats c ON c.tenant_id = m.tenant_id AND c.id = m.employee_chat_id WHERE m.tenant_id = t.tenant_id AND (m.task_id = t.id OR m.id = t.source_chat_message_id) AND instr(lower(m.body), lower(?1)) > 0${messageScope.sql}${directMessageScope} ORDER BY m.created_at LIMIT 1)`
      : "NULL";
    const matches = `SELECT t.id AS taskId, t.title, e.name AS employeeName, t.status, t.created_at AS createdAt, CASE WHEN instr(lower(t.title), lower(?1)) > 0 THEN t.title END AS matchedTitle, CASE WHEN instr(lower(t.body), lower(?1)) > 0 THEN t.body END AS matchedBody, (SELECT r.body FROM task_results r WHERE r.tenant_id = t.tenant_id AND r.task_id = t.id AND r.status IN (${TASK_RESULT_ACCEPTED_STATUSES.map((status) => `'${status}'`).join(",")}) AND ${TASK_RESULT_NO_FAILED_REVIEW_CONDITION} AND instr(lower(r.body), lower(?1)) > 0 ORDER BY r.version DESC LIMIT 1) AS matchedResult, ${message} AS matchedMessage FROM tasks t JOIN employees e ON e.tenant_id = t.tenant_id AND e.id = t.employee_id WHERE t.tenant_id = ?${scope.sql}`;
    const filtered = `FROM (${matches}) WHERE COALESCE(matchedTitle, matchedBody, matchedResult, matchedMessage) IS NOT NULL`;
    const binds = [
      criteria.query,
      ...messageScope.binds,
      ...(criteria.includeMessages ? [criteria.viewerUserId] : []),
      criteria.tenantId,
      ...scope.binds,
    ];
    const rows = await this.database
      .prepare(
        `SELECT * ${filtered} ORDER BY createdAt DESC, taskId LIMIT ? OFFSET ?`,
      )
      .bind(...binds, criteria.limit, criteria.offset)
      .all<TaskSearchRow>();
    const total = await this.database
      .prepare(`SELECT COUNT(*) AS total ${filtered}`)
      .bind(...binds)
      .first<{ total: number }>();
    return {
      items: rows.results.map((row) => hitOf(row, criteria.query)),
      total: total?.total ?? 0,
    };
  }
}

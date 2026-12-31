import type { TaskStatus } from "../../../entity/task";

export type TaskSearchMatchedField = "title" | "body" | "result" | "message";

export type TaskSearchHit = {
  taskId: string;
  title: string;
  employeeName: string;
  status: TaskStatus;
  matchedIn: TaskSearchMatchedField;
  snippet: string;
  createdAt: string;
};

export type TaskSearchCriteria = {
  tenantId: string;
  organizationIds: string[] | null;
  viewerUserId: string;
  includeMessages: boolean;
  query: string;
  limit: number;
  offset: number;
};

export interface TaskSearchRepository {
  search(
    criteria: TaskSearchCriteria,
  ): Promise<{ items: TaskSearchHit[]; total: number }>;
}

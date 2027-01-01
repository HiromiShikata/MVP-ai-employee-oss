import type { TaskStatus } from "../../../entity/task";

export type TaskNeighbor = { id: string; title: string; status: TaskStatus };

export type TaskContextMessage = {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
};

export type TaskContext = {
  previous: TaskNeighbor | null;
  next: TaskNeighbor | null;
  messages: TaskContextMessage[];
};

export interface TaskContextRepository {
  find(criteria: {
    tenantId: string;
    taskId: string;
    organizationIds: string[] | null;
    viewerUserId: string;
    includeMessages: boolean;
  }): Promise<TaskContext | null>;
}

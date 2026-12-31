import type { TaskResult } from "../../../entity/taskResult";

export interface TaskResultRepository {
  listByTaskId(tenantId: string, taskId: string): Promise<TaskResult[]>;
  findLatestAcceptedByTaskId(
    tenantId: string,
    taskId: string,
  ): Promise<TaskResult | null>;
}

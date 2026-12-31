import type { TaskStep } from "../../../entity/taskStep";

export interface TaskStepRepository {
  listByTaskId(tenantId: string, taskId: string): Promise<TaskStep[]>;
}

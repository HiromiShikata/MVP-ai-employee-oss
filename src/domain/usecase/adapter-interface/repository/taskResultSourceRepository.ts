import type { TaskResultSource } from "../../../entity/taskResultSource";

export interface TaskResultSourceRepository {
  listByTaskResultId(
    tenantId: string,
    taskResultId: string,
  ): Promise<TaskResultSource[]>;
}

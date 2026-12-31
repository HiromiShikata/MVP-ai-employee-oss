import type { TaskStepRun } from "../../../entity/taskStepRun";

export interface TaskStepRunRepository {
  listByStepIds(
    tenantId: string,
    taskStepIds: string[],
  ): Promise<TaskStepRun[]>;
}

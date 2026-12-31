import type { TaskResultRevisionRequest } from "../../../entity/taskResultRevisionRequest";

export type TaskResultRevisionRequestWithRequester =
  TaskResultRevisionRequest & { requesterName: string };

export interface TaskResultRevisionRequestRepository {
  listByTaskResultId(
    tenantId: string,
    taskResultId: string,
  ): Promise<TaskResultRevisionRequestWithRequester[]>;
  create(
    request: TaskResultRevisionRequest,
  ): Promise<TaskResultRevisionRequest>;
}

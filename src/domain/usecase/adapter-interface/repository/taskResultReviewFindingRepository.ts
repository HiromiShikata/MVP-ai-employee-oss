import type { TaskResultReviewFinding } from "../../../entity/taskResultReviewFinding";

export interface TaskResultReviewFindingRepository {
  listByTaskResultReviewId(
    tenantId: string,
    taskResultReviewId: string,
  ): Promise<TaskResultReviewFinding[]>;
}

import type { TaskResultReview } from "../../../entity/taskResultReview";

export interface TaskResultReviewRepository {
  listByTaskResultId(
    tenantId: string,
    taskResultId: string,
  ): Promise<TaskResultReview[]>;
}

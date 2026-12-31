export const TASK_RESULT_NO_FAILED_REVIEW_CONDITION =
  "NOT EXISTS (SELECT 1 FROM task_result_reviews rr WHERE rr.tenant_id = r.tenant_id AND rr.task_result_id = r.id AND rr.status = 'failed')";

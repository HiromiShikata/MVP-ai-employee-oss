export const TASK_RESULT_REVISION_BODY_MAX_LENGTH = 2000;
export const TASK_RESULT_REVISION_REQUEST_MAX_COUNT = 100;

export type TaskResultRevisionRequest = {
  id: string;
  tenantId: string;
  taskResultId: string;
  startLine: number | null;
  endLine: number | null;
  body: string;
  requestedByUserId: string | null;
  resolvedTaskResultId: string | null;
  round?: number | null;
  createdAt: string;
};

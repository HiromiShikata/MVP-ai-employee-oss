export const TASK_RESULT_STATUSES = [
  "draft",
  "failed",
  "passed",
  "delivered",
] as const;
export type TaskResultStatus = (typeof TASK_RESULT_STATUSES)[number];
export const TASK_RESULT_ACCEPTED_STATUSES: readonly TaskResultStatus[] = [
  "passed",
  "delivered",
];
export type TaskResult = {
  id: string;
  tenantId: string;
  taskId: string;
  version: number;
  round?: number;
  body: string;
  status: TaskResultStatus;
  createdAt: string;
};
export function taskResultLines(body: string): string[] {
  return body.split(/\r\n|\n/);
}

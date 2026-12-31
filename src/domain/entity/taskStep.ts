export const TASK_STEP_KINDS = ["work", "check", "deliver"] as const;
export type TaskStepKind = (typeof TASK_STEP_KINDS)[number];
export type TaskStep = {
  id: string;
  tenantId: string;
  taskId: string;
  position: number;
  round?: number;
  kind: TaskStepKind;
  status?: "waiting" | "done";
  instruction: string;
};

import type { EmployeeAiModelName } from "./employeeAiModel";

export type TaskPlanningAiUsage = {
  id: string;
  tenantId: string;
  taskId: string;
  model: EmployeeAiModelName;
  inputTokens: number;
  outputTokens: number;
  costYen: number;
  createdAt: string;
};

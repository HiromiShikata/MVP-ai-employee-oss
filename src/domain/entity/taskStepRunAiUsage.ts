import type { EmployeeAiModelName } from "./employeeAiModel";

export type TaskStepRunAiUsage = {
  id: string;
  tenantId: string;
  taskStepRunId: string;
  model: EmployeeAiModelName;
  inputTokens: number;
  outputTokens: number;
  costYen: number;
};

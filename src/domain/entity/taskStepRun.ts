export type TaskStepRun = {
  id: string;
  tenantId: string;
  taskStepId: string;
  startedAt: string;
  endedAt: string | null;
  result: "passed" | "failed" | null;
  outcome?: "passed" | "failed" | null;
  output?: string | null;
  error?: string | null;
};

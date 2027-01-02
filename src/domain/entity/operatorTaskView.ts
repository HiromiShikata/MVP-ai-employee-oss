export type OperatorTaskView = {
  taskId: string;
  tenantName: string;
  employeeName: string;
  taskTypeName: string | null;
  title: string | null;
  createdAt: string;
  costYen: number;
  consulted: boolean;
};

export type TaskResultReview = {
  id: string;
  tenantId: string;
  taskResultId: string;
  reviewer: string;
  status: "passed" | "failed";
  createdAt: string;
};

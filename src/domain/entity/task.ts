export const TASK_STATUSES = [
  "waiting",
  "working",
  "held",
  "delivered",
  "completed",
  "canceled",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_HELD_REASONS = [
  "operator_consultation",
  "customer_consultation",
  "account_expired",
  "contract_stopped",
] as const;
export type TaskHeldReason = (typeof TASK_HELD_REASONS)[number];
export const TASK_TITLE_MAX_LENGTH = 200;
export const TASK_BODY_MAX_LENGTH = 10000;
export type Task = {
  id: string;
  tenantId: string;
  employeeId: string;
  organizationId: string;
  taskTypeId: string | null;
  title: string;
  body: string;
  status: TaskStatus;
  heldReason: TaskHeldReason | null;
  costLimitHeld?: boolean;
  operatorGuided?: boolean;
  estimatedMinutes?: number | null;
  estimatedFinishAt?: string | null;
  startedAt?: string | null;
  position: number;
  sourceEmployeeChatMessageId?: string | null;
  createdAt: string;
};
export type TaskSchedule = {
  estimatedMinutes: number | null;
  estimatedFinishAt: string | null;
  startedAt: string | null;
};
export type TaskAssignment = {
  employeeName: string;
  occupationName: string;
  employeePhotoKey: string | null;
  organizationName: string;
};
export type TaskDisplay = TaskSchedule &
  TaskAssignment & {
    openCustomerConsultationId: string | null;
    waitingOrder?: number;
  };

export type TaskWithDisplay = Task & Partial<TaskDisplay>;

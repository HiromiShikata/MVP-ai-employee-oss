import type { Actor } from "../../entity/actor";

export type EmployeeChatTaskStartInput = {
  tenantId: string;
  actor: Actor;
  employeeId: string;
  organizationId: string;
  title: string;
  body: string;
  sourceEmployeeChatMessageId: string;
};

export type EmployeeChatTaskQueuePositionInput = {
  tenantId: string;
  employeeId: string;
  taskId: string;
};

export interface EmployeeChatTaskStarter {
  start(input: EmployeeChatTaskStartInput): Promise<{
    taskId: string;
    position: number;
    estimatedFinishAt: string | null;
  }>;
  getQueuePosition(input: EmployeeChatTaskQueuePositionInput): Promise<{
    taskId: string;
    position: number;
    estimatedFinishAt: string | null;
  }>;
}

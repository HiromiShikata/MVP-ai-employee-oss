import type {
  Task,
  TaskSchedule,
  TaskStatus,
  TaskWithDisplay,
} from "../../../entity/task";

export type TaskListQuery = {
  tenantId: string;
  organizationIds: string[] | null;
  limit: number;
  offset: number;
};

export interface TaskRepository {
  findById(tenantId: string, id: string): Promise<TaskWithDisplay | null>;
  list(
    query: TaskListQuery,
  ): Promise<{ items: TaskWithDisplay[]; total: number }>;
  findBySourceChatMessageId(
    tenantId: string,
    sourceEmployeeChatMessageId: string,
  ): Promise<Task | null>;
  maximumOpenPosition(
    tenantId: string,
    employeeId: string,
  ): Promise<number | null>;
  minimumWaitingPosition(
    tenantId: string,
    employeeId: string,
  ): Promise<number | null>;
  openQueue(
    tenantId: string,
    employeeId: string,
  ): Promise<(Task & TaskSchedule)[]>;
  saveSchedules(
    tenantId: string,
    schedules: Array<
      { taskId: string } & Pick<
        TaskSchedule,
        "estimatedMinutes" | "estimatedFinishAt"
      >
    >,
  ): Promise<void>;
  taskTypeStandardMinutes(taskTypeId: string): Promise<number | null>;
  create(task: Task): Promise<Task>;
  update(task: Task, expectedStatus: TaskStatus): Promise<boolean>;
}

import type { Task, TaskSchedule, TaskStatus } from "../entity/task";
import type { TaskRepository } from "./adapter-interface/repository/taskRepository";
import type { TaskDependencies } from "./taskDependencies";

export const TASK_STANDARD_MINUTES_UNTYPED = 30;

type TaskQueueScheduleDependencies = {
  tasks: Pick<
    TaskRepository,
    "openQueue" | "saveSchedules" | "taskTypeStandardMinutes"
  >;
  now: () => Date;
};

export async function taskQueueTaskMoveNext(
  dependencies: Pick<TaskDependencies, "tasks">,
  task: Task,
  expectedStatus: TaskStatus = task.status,
): Promise<Task | null> {
  const queue = await dependencies.tasks.openQueue(
    task.tenantId,
    task.employeeId,
  );
  const working = queue.find((queuedTask) => queuedTask.status === "working");
  const minimumWaitingPosition = queue
    .filter((queuedTask) => queuedTask.status === "waiting")
    .reduce<number | null>(
      (minimum, queuedTask) =>
        minimum === null
          ? queuedTask.position
          : Math.min(minimum, queuedTask.position),
      null,
    );
  const position = working
    ? working.position + 1
    : (minimumWaitingPosition ?? task.position) - 1;
  const storedTask = queue.find((queuedTask) => queuedTask.id === task.id);
  if (storedTask?.status === "waiting" && storedTask.position === position) {
    return task;
  }

  const shifted = queue.filter(
    (queuedTask) =>
      queuedTask.status === "waiting" &&
      queuedTask.id !== task.id &&
      queuedTask.position >= position &&
      (storedTask?.status !== "waiting" ||
        (storedTask.position > position
          ? queuedTask.position < storedTask.position
          : queuedTask.position === position)),
  );
  const updated = await dependencies.tasks.update(
    { ...task, position },
    expectedStatus,
  );
  if (!updated) return null;
  for (const queuedTask of shifted) {
    const shiftedTask = { ...queuedTask, position: queuedTask.position + 1 };
    if (!(await dependencies.tasks.update(shiftedTask, queuedTask.status))) {
      return null;
    }
  }
  return { ...task, position };
}

export async function taskQueueScheduleRefresh(
  dependencies: TaskQueueScheduleDependencies,
  queue: { tenantId: string; employeeId: string },
): Promise<void> {
  const now = dependencies.now();
  let cursor = now;
  const tasks = await dependencies.tasks.openQueue(
    queue.tenantId,
    queue.employeeId,
  );
  const schedules: Array<
    { taskId: string } & Pick<
      TaskSchedule,
      "estimatedMinutes" | "estimatedFinishAt"
    >
  > = [];

  for (const task of tasks) {
    const estimatedMinutes =
      task.estimatedMinutes ??
      (task.taskTypeId === null
        ? null
        : await dependencies.tasks.taskTypeStandardMinutes(task.taskTypeId)) ??
      TASK_STANDARD_MINUTES_UNTYPED;
    let estimatedFinishAt = task.estimatedFinishAt;
    if (task.status === "working") {
      estimatedFinishAt ??= new Date(
        now.getTime() + estimatedMinutes * 60_000,
      ).toISOString();
      const finish = new Date(estimatedFinishAt);
      const remainingMinutes = Math.max(
        0,
        (finish.getTime() - now.getTime()) / 60_000,
      );
      cursor = new Date(
        Math.max(cursor.getTime(), now.getTime() + remainingMinutes * 60_000),
      );
    } else if (task.status === "waiting") {
      cursor = new Date(cursor.getTime() + estimatedMinutes * 60_000);
      estimatedFinishAt = cursor.toISOString();
    } else {
      estimatedFinishAt = null;
    }
    schedules.push({ taskId: task.id, estimatedMinutes, estimatedFinishAt });
  }

  await dependencies.tasks.saveSchedules(queue.tenantId, schedules);
}

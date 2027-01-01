import type { EmployeeChatTaskStarter } from "./adapter-interface/employeeChatTaskStarter";
import { taskCreate } from "./taskCreateUseCase";
import type { TaskDependencies } from "./taskDependencies";
import { taskWaitingOrder } from "./taskQueryUseCase";
export function employeeChatTaskStarterOf(
  dependencies: TaskDependencies,
): EmployeeChatTaskStarter {
  async function queuePosition(
    input: Pick<
      Parameters<EmployeeChatTaskStarter["getQueuePosition"]>[0],
      "tenantId" | "employeeId" | "taskId"
    >,
  ) {
    const queue = await dependencies.tasks.openQueue(
      input.tenantId,
      input.employeeId,
    );
    const queuedTask = queue.find((item) => item.id === input.taskId);
    return {
      taskId: input.taskId,
      position: taskWaitingOrder(queue, input.taskId),
      estimatedFinishAt: queuedTask?.estimatedFinishAt ?? null,
    };
  }

  return {
    async start(input) {
      const task = await taskCreate(dependencies, {
        tenantId: input.tenantId,
        actor: input.actor,
        employeeId: input.employeeId,
        organizationId: input.organizationId,
        taskTypeId: null,
        title: input.title,
        body: input.body,
        sourceEmployeeChatMessageId: input.sourceEmployeeChatMessageId,
      });
      return queuePosition({
        tenantId: input.tenantId,
        employeeId: input.employeeId,
        taskId: task.id,
      });
    },
    async getQueuePosition(input) {
      return queuePosition(input);
    },
  };
}

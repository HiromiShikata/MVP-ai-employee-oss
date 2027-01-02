import type { Actor } from "../entity/actor";
import { actorRequirePermission, actorRequireTenant } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import type { Task, TaskWithDisplay } from "../entity/task";
import { listPageValidate } from "./listPageValidate";
import { organizationVisibleIds } from "./organizationAccessUseCase";
import type { TaskDependencies } from "./taskDependencies";
import { taskMembershipLoad, taskOrganizationVisible } from "./taskMembership";
import {
  taskQueueScheduleRefresh,
  taskQueueTaskMoveNext,
} from "./taskQueueScheduleUseCase";

export type TaskListResult = { items: TaskWithDisplay[]; total: number };

export function taskWaitingOrder(
  queue: Array<Task & { position: number }>,
  taskId: string,
): number {
  const waitingTasks = queue
    .filter((queuedTask) => queuedTask.status === "waiting")
    .sort((left, right) => left.position - right.position);
  return waitingTasks.findIndex((queuedTask) => queuedTask.id === taskId) + 1;
}

export async function taskList(
  dependencies: TaskDependencies,
  actor: Actor,
  page: { limit: number; offset: number },
): Promise<TaskListResult> {
  const tenantActor = actorRequirePermission(actor, "task_view");
  listPageValidate(page);
  const organizationIds = tenantActor.isOwner
    ? null
    : organizationVisibleIds(
        await taskMembershipLoad(dependencies, tenantActor),
      );
  return dependencies.tasks.list({
    tenantId: tenantActor.tenantId,
    organizationIds,
    limit: page.limit,
    offset: page.offset,
  });
}

async function taskLoadVisible(
  dependencies: TaskDependencies,
  actor: Actor,
  id: string,
): Promise<TaskWithDisplay> {
  const tenantActor = actorRequireTenant(actor);
  const task = await dependencies.tasks.findById(tenantActor.tenantId, id);
  if (!task) throw new DomainError("not_found", "見つかりません");
  const membership = await taskMembershipLoad(dependencies, tenantActor);
  if (!taskOrganizationVisible(tenantActor, membership, task.organizationId)) {
    throw new DomainError("not_found", "見つかりません");
  }
  return task;
}

export async function taskGet(
  dependencies: TaskDependencies,
  actor: Actor,
  id: string,
): Promise<TaskWithDisplay> {
  const tenantActor = actorRequirePermission(actor, "task_view");
  const task = await taskLoadVisible(dependencies, tenantActor, id);
  if (task.status !== "waiting") return task;
  const queue = await dependencies.tasks.openQueue(
    task.tenantId,
    task.employeeId,
  );
  return {
    ...task,
    waitingOrder: taskWaitingOrder(queue, task.id),
  };
}

export async function taskCancel(
  dependencies: TaskDependencies,
  actor: Actor,
  id: string,
): Promise<Task> {
  const task = await taskLoadChangeable(dependencies, actor, id);
  if (task.status === "canceled") return task;
  if (!["waiting", "working", "held"].includes(task.status)) {
    throw new DomainError("invalid", "この状態の仕事は取り消せません");
  }
  const canceled: Task = { ...task, status: "canceled", heldReason: null };
  const result = await taskUpdateWithExpectedStatus(
    dependencies,
    canceled,
    task.status,
  );
  await taskQueueScheduleRefresh(dependencies, task);
  return result;
}

export async function taskMoveToFront(
  dependencies: TaskDependencies,
  actor: Actor,
  id: string,
): Promise<Task> {
  const task = await taskLoadChangeable(dependencies, actor, id);
  if (task.status !== "waiting") {
    throw new DomainError("invalid", "待っている仕事だけ順番を変えられます");
  }
  const moved = await taskQueueTaskMoveNext(dependencies, task);
  if (moved === null) {
    throw new DomainError("invalid", "仕事の状態が変わったため更新できません");
  }
  if (moved.position === task.position) return moved;
  await taskQueueScheduleRefresh(dependencies, task);
  return moved;
}

export async function taskAccept(
  dependencies: TaskDependencies,
  actor: Actor,
  id: string,
): Promise<Task> {
  const task = await taskLoadChangeable(dependencies, actor, id);
  if (task.status === "completed") return task;
  if (task.status !== "delivered") {
    throw new DomainError("invalid", "届いた成果がある仕事だけ受け取れます");
  }
  const accepted: Task = { ...task, status: "completed" };
  return taskUpdateWithExpectedStatus(dependencies, accepted, task.status);
}

async function taskUpdateWithExpectedStatus(
  dependencies: TaskDependencies,
  task: Task,
  expectedStatus: Task["status"],
): Promise<Task> {
  const updated = await dependencies.tasks.update(task, expectedStatus);
  if (updated !== false) return task;
  const latest = await dependencies.tasks.findById(task.tenantId, task.id);
  if (latest?.status === task.status) return latest;
  throw new DomainError("invalid", "仕事の状態が変わったため更新できません");
}

async function taskLoadChangeable(
  dependencies: TaskDependencies,
  actor: Actor,
  id: string,
): Promise<TaskWithDisplay> {
  const tenantActor = actorRequireTenant(actor);
  if (
    !tenantActor.isOwner &&
    !tenantActor.permissions.includes("task_request")
  ) {
    throw new DomainError("forbidden", "この操作の権限がありません");
  }
  return taskLoadVisible(dependencies, tenantActor, id);
}

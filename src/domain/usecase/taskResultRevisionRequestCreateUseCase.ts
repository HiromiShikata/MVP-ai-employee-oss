import type { Actor } from "../entity/actor";
import { actorRequirePermission } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import type { Task } from "../entity/task";
import { taskResultLines } from "../entity/taskResult";
import {
  TASK_RESULT_REVISION_BODY_MAX_LENGTH,
  TASK_RESULT_REVISION_REQUEST_MAX_COUNT,
  type TaskResultRevisionRequest,
} from "../entity/taskResultRevisionRequest";
import type { TaskRepository } from "./adapter-interface/repository/taskRepository";
import type { TaskResultRepository } from "./adapter-interface/repository/taskResultRepository";
import type { TaskResultRevisionRequestRepository } from "./adapter-interface/repository/taskResultRevisionRequestRepository";
import type { OrganizationVisibility } from "./organizationVisibility";
import { taskLoadInScope } from "./taskProgressQueryUseCase";
import { taskQueueScheduleRefresh } from "./taskQueueScheduleUseCase";

export type TaskResultRevisionRequestDependencies = {
  tasks: Pick<
    TaskRepository,
    | "findById"
    | "openQueue"
    | "update"
    | "saveSchedules"
    | "taskTypeStandardMinutes"
  >;
  taskResults: Pick<TaskResultRepository, "findLatestAcceptedByTaskId">;
  taskResultRevisionRequests: Pick<
    TaskResultRevisionRequestRepository,
    "create"
  >;
  users: OrganizationVisibility;
  now: () => Date;
  newId: () => string;
};

export type TaskResultRevisionRequestInput = {
  taskId: string;
  taskResultId: string;
  requests: { startLine: number; endLine: number; body: string }[];
};

function requestsValidate(
  requests: TaskResultRevisionRequestInput["requests"],
  lineCount: number,
): void {
  const invalid = () =>
    new DomainError("invalid", "直してほしい行と内容を確かめてください");
  if (
    requests.length === 0 ||
    requests.length > TASK_RESULT_REVISION_REQUEST_MAX_COUNT
  ) {
    throw invalid();
  }
  for (const { startLine, endLine, body } of requests) {
    const length = body.trim().length;
    if (
      !Number.isInteger(startLine) ||
      !Number.isInteger(endLine) ||
      startLine < 1 ||
      endLine < startLine ||
      endLine > lineCount ||
      length === 0 ||
      length > TASK_RESULT_REVISION_BODY_MAX_LENGTH
    ) {
      throw invalid();
    }
  }
}

export async function taskResultRevisionRequestCreate(
  dependencies: TaskResultRevisionRequestDependencies,
  actor: Actor,
  input: TaskResultRevisionRequestInput,
): Promise<{ task: Task; requests: TaskResultRevisionRequest[] }> {
  const tenantActor = actorRequirePermission(actor, "task_request");
  const task = await taskLoadInScope(dependencies, tenantActor, input.taskId);
  if (task.status === "completed" || task.status === "canceled") {
    throw new DomainError("invalid", "この状態の仕事は直しを頼めません");
  }
  const result = await dependencies.taskResults.findLatestAcceptedByTaskId(
    task.tenantId,
    task.id,
  );
  if (!result || result.id !== input.taskResultId) {
    throw new DomainError(
      "invalid",
      "成果が新しくなったため、開き直してください",
    );
  }
  requestsValidate(input.requests, taskResultLines(result.body).length);
  const createdAt = dependencies.now().toISOString();
  const requests: TaskResultRevisionRequest[] = [];
  for (const { startLine, endLine, body } of input.requests) {
    requests.push(
      await dependencies.taskResultRevisionRequests.create({
        id: dependencies.newId(),
        tenantId: task.tenantId,
        taskResultId: result.id,
        startLine,
        endLine,
        body: body.trim(),
        requestedByUserId: tenantActor.id,
        resolvedTaskResultId: null,
        createdAt,
      }),
    );
  }
  if (task.status !== "delivered") return { task, requests };
  const returned: Task = { ...task, status: "waiting" };
  const updated = await dependencies.tasks.update(returned, task.status);
  if (updated !== false) {
    await taskQueueScheduleRefresh(dependencies, returned);
    return { task: returned, requests };
  }
  const latest = await dependencies.tasks.findById(task.tenantId, task.id);
  if (latest?.status === "waiting") return { task: latest, requests };
  throw new DomainError("invalid", "仕事の状態が変わったため更新できません");
}

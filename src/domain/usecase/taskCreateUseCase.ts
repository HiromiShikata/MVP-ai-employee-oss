import type { Actor } from "../entity/actor";
import { actorRequirePermission } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import { employeeContractAcceptsWork } from "../entity/employeeContract";
import {
  TASK_BODY_MAX_LENGTH,
  TASK_TITLE_MAX_LENGTH,
  type Task,
} from "../entity/task";
import type { TaskDependencies } from "./taskDependencies";
import { taskMembershipLoad, taskOrganizationVisible } from "./taskMembership";
import { taskQueueScheduleRefresh } from "./taskQueueScheduleUseCase";

export type TaskCreateInput = {
  tenantId: string;
  actor: Actor;
  employeeId: string;
  organizationId: string;
  taskTypeId: string | null;
  title: string;
  body: string;
  sourceEmployeeChatMessageId: string | null;
};

function textRequire(
  value: string,
  maxLength: number,
  message: string,
): string {
  const text = value.trim();
  if (!text || text.length > maxLength) {
    throw new DomainError("invalid", message);
  }
  return text;
}

export async function taskCreate(
  dependencies: TaskDependencies,
  input: TaskCreateInput,
): Promise<Task> {
  const tenantActor = actorRequirePermission(input.actor, "task_request");
  if (input.tenantId !== tenantActor.tenantId) {
    throw new DomainError("not_found", "見つかりません");
  }
  const tenantId = tenantActor.tenantId;
  const title = textRequire(
    input.title,
    TASK_TITLE_MAX_LENGTH,
    `仕事の題名は 1 から ${TASK_TITLE_MAX_LENGTH} 文字で入力してください`,
  );
  const body = textRequire(
    input.body,
    TASK_BODY_MAX_LENGTH,
    `仕事の内容は 1 から ${TASK_BODY_MAX_LENGTH} 文字で入力してください`,
  );
  if (input.sourceEmployeeChatMessageId !== null) {
    const existing = await dependencies.tasks.findBySourceChatMessageId(
      tenantId,
      input.sourceEmployeeChatMessageId,
    );
    if (existing) return existing;
  }
  const entry = await dependencies.employeeRoster.findEntry(
    tenantId,
    input.employeeId,
  );
  if (!entry) throw new DomainError("not_found", "見つかりません");
  if (!employeeContractAcceptsWork(entry.contract, dependencies.now())) {
    throw new DomainError("invalid", "契約が終わった社員には仕事を頼めません");
  }
  const membership = await taskMembershipLoad(dependencies, tenantActor);
  if (!taskOrganizationVisible(tenantActor, membership, input.organizationId)) {
    throw new DomainError("not_found", "見つかりません");
  }
  if (!entry.organizationIds.includes(input.organizationId)) {
    throw new DomainError("invalid", "AI社員がこの部署で仕事を受けていません");
  }
  if (input.taskTypeId !== null) {
    const taskTypeIds = await dependencies.employees.occupationTaskTypeIds(
      entry.employee.occupationId,
    );
    if (!taskTypeIds.includes(input.taskTypeId)) {
      throw new DomainError("invalid", "AI社員の役割にない仕事の種類です");
    }
  }
  const maximum = await dependencies.tasks.maximumOpenPosition(
    tenantId,
    entry.employee.id,
  );
  const task = await dependencies.tasks.create({
    id: dependencies.newId(),
    tenantId,
    employeeId: entry.employee.id,
    organizationId: input.organizationId,
    taskTypeId: input.taskTypeId,
    title,
    body,
    status: "waiting",
    heldReason: null,
    position: (maximum ?? 0) + 1,
    sourceEmployeeChatMessageId: input.sourceEmployeeChatMessageId,
    createdAt: dependencies.now().toISOString(),
  });
  const result = { ...task };
  await taskQueueScheduleRefresh(dependencies, task);
  await dependencies.employeeRunnerWaker?.wake(tenantId, entry.employee.id);
  return result;
}

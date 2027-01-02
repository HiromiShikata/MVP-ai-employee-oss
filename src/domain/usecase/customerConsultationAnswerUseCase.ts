import type { Actor } from "../entity/actor";
import { actorRequirePermission, actorRequireTenant } from "../entity/actor";
import {
  CUSTOMER_CONSULTATION_TEXT_MAX_LENGTH,
  type CustomerConsultation,
  type CustomerConsultationAnswer,
} from "../entity/customerConsultation";
import type { CustomerConsultationOption } from "../entity/customerConsultationOption";
import { DomainError } from "../entity/domainError";
import type { Task } from "../entity/task";
import type { TaskDependencies } from "./taskDependencies";
import { taskMembershipLoad, taskOrganizationVisible } from "./taskMembership";
import {
  taskQueueScheduleRefresh,
  taskQueueTaskMoveNext,
} from "./taskQueueScheduleUseCase";

export type CustomerConsultationAnswerInput = {
  tenantId: string;
  actor: Actor;
  customerConsultationId: string;
  answer: { kind: "option"; optionId: string } | { kind: "text"; text: string };
};

export type CustomerConsultationAnswerResult = {
  consultation: CustomerConsultation;
  task: Task;
  accepted: boolean;
};

async function consultationLoad(
  dependencies: TaskDependencies,
  actor: Actor,
  tenantId: string,
  id: string,
) {
  const detail = await dependencies.customerConsultations.findById(
    tenantId,
    id,
  );
  if (!detail) throw new DomainError("not_found", "見つかりません");
  const task = await dependencies.tasks.findById(
    tenantId,
    detail.consultation.taskId,
  );
  if (!task) throw new DomainError("not_found", "見つかりません");
  const membership = await taskMembershipLoad(dependencies, actor);
  if (!taskOrganizationVisible(actor, membership, task.organizationId)) {
    throw new DomainError("not_found", "見つかりません");
  }
  return { ...detail, task };
}

export async function customerConsultationAnswer(
  dependencies: TaskDependencies,
  input: CustomerConsultationAnswerInput,
): Promise<CustomerConsultationAnswerResult> {
  const tenantActor = actorRequirePermission(input.actor, "task_request");
  if (input.tenantId !== tenantActor.tenantId) {
    throw new DomainError("not_found", "見つかりません");
  }
  const tenantId = tenantActor.tenantId;
  const current = await consultationLoad(
    dependencies,
    tenantActor,
    tenantId,
    input.customerConsultationId,
  );
  if (current.consultation.answer !== null) {
    return {
      consultation: current.consultation,
      task: current.task,
      accepted: false,
    };
  }
  const answeredAt = dependencies.now().toISOString();
  const answer = answerBuild(input, current.options, answeredAt);
  const recorded =
    await dependencies.customerConsultations.recordAnswerIfUnanswered(
      tenantId,
      current.consultation.id,
      answer,
    );
  if (!recorded) {
    const latest = await consultationLoad(
      dependencies,
      tenantActor,
      tenantId,
      input.customerConsultationId,
    );
    return {
      consultation: latest.consultation,
      task: latest.task,
      accepted: false,
    };
  }
  const task = await taskResumeIfHeldByConsultation(dependencies, current.task);
  return {
    consultation: { ...current.consultation, answer },
    task,
    accepted: true,
  };
}

function answerBuild(
  input: CustomerConsultationAnswerInput,
  options: { id: string }[],
  answeredAt: string,
): CustomerConsultationAnswer {
  if (input.answer.kind === "option") {
    const optionId = input.answer.optionId;
    if (!options.some((option) => option.id === optionId)) {
      throw new DomainError("invalid", "選択肢にない答えです");
    }
    return { kind: "option", optionId, answeredAt };
  }
  const text = input.answer.text.trim();
  if (!text || text.length > CUSTOMER_CONSULTATION_TEXT_MAX_LENGTH) {
    throw new DomainError(
      "invalid",
      `答えは 1 から ${CUSTOMER_CONSULTATION_TEXT_MAX_LENGTH} 文字で入力してください`,
    );
  }
  return { kind: "text", text, answeredAt };
}

async function taskResumeIfHeldByConsultation(
  dependencies: TaskDependencies,
  task: Task,
): Promise<Task> {
  if (task.status !== "held" || task.heldReason !== "customer_consultation") {
    return task;
  }
  const resumed: Task = {
    ...task,
    status: "waiting",
    heldReason: null,
  };
  const updated = await taskQueueTaskMoveNext(
    dependencies,
    resumed,
    task.status,
  );
  if (updated !== null) {
    await taskQueueScheduleRefresh(dependencies, updated);
    return updated;
  }
  const latest = await dependencies.tasks.findById(task.tenantId, task.id);
  if (latest?.status === resumed.status) return latest;
  throw new DomainError("invalid", "仕事の状態が変わったため更新できません");
}

export async function customerConsultationGet(
  dependencies: TaskDependencies,
  actor: Actor,
  customerConsultationId: string,
): Promise<{
  consultation: CustomerConsultation;
  options: CustomerConsultationOption[];
  task: Task;
}> {
  const tenantActor = actorRequireTenant(actor);
  if (
    !tenantActor.isOwner &&
    !tenantActor.permissions.includes("task_view") &&
    !tenantActor.permissions.includes("task_request")
  ) {
    throw new DomainError("forbidden", "この操作の権限がありません");
  }
  const loaded = await consultationLoad(
    dependencies,
    tenantActor,
    tenantActor.tenantId,
    customerConsultationId,
  );
  return {
    consultation: loaded.consultation,
    options: loaded.options,
    task: loaded.task,
  };
}

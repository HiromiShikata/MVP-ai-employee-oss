import type { Actor } from "../entity/actor";
import { actorRequireSuperAdmin } from "../entity/actor";
import type { CustomerConsultation } from "../entity/customerConsultation";
import type { CustomerConsultationOption } from "../entity/customerConsultationOption";
import { DomainError } from "../entity/domainError";
import type {
  OperatorConsultation,
  OperatorConsultationMessage,
} from "../entity/operatorConsultation";
import type { Task } from "../entity/task";
import { taskQueueScheduleRefresh } from "./taskQueueScheduleUseCase";
import type { TaskRunnerDependencies } from "./taskRunnerUseCase";

export const OPERATOR_CONSULTATION_DECISIONS = [
  "proceed",
  "ask_customer",
] as const;

export type OperatorConsultationDecision =
  (typeof OPERATOR_CONSULTATION_DECISIONS)[number];

export type CustomerQuestionInput = {
  body: string;
  options: { label: string; consequence: string }[];
};

export type OperatorConsultationAnswerInput = {
  actor: Actor;
  operatorConsultationId: string;
  body: string;
  decision: OperatorConsultationDecision;
  customerQuestion: CustomerQuestionInput | null;
};

export type OperatorConsultationAnswerResult = {
  consultation: OperatorConsultation;
  task: Task;
  customerConsultation: CustomerConsultation | null;
};

export const RUNNER_OPERATOR_ACTOR: Actor = {
  id: "runner-operator",
  name: "運営",
  email: "",
  tenantId: null,
  tenantName: null,
  isSuperAdmin: true,
  isOwner: false,
  permissions: [],
};

const MINIMUM_CUSTOMER_OPTIONS = 2;

function requireNonBlank(value: string, message: string): string {
  const trimmed = value.trim();
  if (trimmed === "") {
    throw new DomainError("invalid", message);
  }
  return trimmed;
}

function validateDecision(
  decision: OperatorConsultationDecision,
  customerQuestion: CustomerQuestionInput | null,
): CustomerQuestionInput | null {
  if (decision === "proceed") {
    if (customerQuestion !== null) {
      throw new DomainError(
        "invalid",
        "進め方を決めるときに、お客様への質問は付けられません",
      );
    }
    return null;
  }
  if (customerQuestion === null) {
    throw new DomainError("invalid", "お客様への質問が必要です");
  }
  if (customerQuestion.options.length < MINIMUM_CUSTOMER_OPTIONS) {
    throw new DomainError(
      "invalid",
      `お客様への質問には選択肢が ${MINIMUM_CUSTOMER_OPTIONS} つ以上必要です`,
    );
  }
  return {
    body: requireNonBlank(customerQuestion.body, "質問の本文が空です"),
    options: customerQuestion.options.map((option) => ({
      label: requireNonBlank(option.label, "選択肢の名前が空です"),
      consequence: requireNonBlank(
        option.consequence,
        "選択肢を選んだ後に起きることが空です",
      ),
    })),
  };
}

export class OperatorConsultationAnswerUseCase {
  public constructor(private readonly deps: TaskRunnerDependencies) {}

  public async execute(
    input: OperatorConsultationAnswerInput,
  ): Promise<OperatorConsultationAnswerResult> {
    actorRequireSuperAdmin(input.actor);
    const body = requireNonBlank(input.body, "運営の答えが空です");
    const question = validateDecision(input.decision, input.customerQuestion);
    const consultation = await this.deps.repository.findOperatorConsultation(
      input.operatorConsultationId,
    );
    if (!consultation) {
      throw new DomainError("not_found", "運営への相談が見つかりません");
    }
    if (consultation.status !== "open") {
      throw new DomainError("conflict", "この相談にはもう答えています");
    }
    const task = await this.deps.repository.findTask(
      consultation.tenantId,
      consultation.taskId,
    );
    if (
      task?.status !== "held" ||
      task.heldReason !== "operator_consultation"
    ) {
      throw new DomainError(
        "conflict",
        "この仕事は運営の相談で止まっていません",
      );
    }
    const answeredAt = this.deps.now().toISOString();
    const answered: OperatorConsultation = {
      ...consultation,
      status: "answered",
    };
    await this.deps.repository.saveOperatorConsultation(answered);
    const message: OperatorConsultationMessage = {
      id: this.deps.newId(),
      tenantId: consultation.tenantId,
      operatorConsultationId: consultation.id,
      author: "operator",
      body,
      createdAt: answeredAt,
    };
    await this.deps.repository.insertOperatorConsultationMessage(message);
    if (question === null) {
      const waiting = await this.deps.repository.listWaitingTasks(
        task.tenantId,
        task.employeeId,
      );
      const head = Math.min(
        task.position,
        ...waiting.map((candidate) => candidate.position),
      );
      const resumed: Task = {
        ...task,
        status: "waiting",
        heldReason: null,
        operatorGuided: true,
        position: head - 1,
      };
      await this.deps.repository.saveTask(resumed);
      await taskQueueScheduleRefresh(this.deps, {
        tenantId: resumed.tenantId,
        employeeId: resumed.employeeId,
      });
      return {
        consultation: answered,
        task: resumed,
        customerConsultation: null,
      };
    }
    const customerConsultation: CustomerConsultation = {
      id: this.deps.newId(),
      tenantId: consultation.tenantId,
      taskId: task.id,
      operatorConsultationId: consultation.id,
      body: question.body,
      status: "open",
      createdAt: answeredAt,
    };
    const options: CustomerConsultationOption[] = question.options.map(
      (option, index) => ({
        id: this.deps.newId(),
        tenantId: consultation.tenantId,
        customerConsultationId: customerConsultation.id,
        position: index + 1,
        label: option.label,
        consequence: option.consequence,
      }),
    );
    await this.deps.repository.insertCustomerConsultation(
      customerConsultation,
      options,
    );
    const held: Task = { ...task, heldReason: "customer_consultation" };
    await this.deps.repository.saveTask(held);
    return {
      consultation: answered,
      task: held,
      customerConsultation,
    };
  }
}

import { type Actor, actorRequireSuperAdmin } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import type {
  OperatorConsultationDetail,
  OperatorConsultationSummary,
} from "../entity/operatorConsultationView";
import type { Dependencies } from "./dependencies";
import type { OperatorConsultationAnswerInput } from "./operatorConsultationAnswerUseCase";

function invalid(): never {
  throw new DomainError("invalid", "入力内容を確認してください");
}

async function operatorConsultationRequireOpen(
  dependencies: Dependencies,
  id: string,
): Promise<OperatorConsultationDetail> {
  const consultation = await dependencies.operatorConsultations.findDetail(id);
  if (!consultation) {
    throw new DomainError("not_found", "相談が見つかりません");
  }
  if (consultation.status === "answered") {
    throw new DomainError("conflict", "この相談は回答済みです");
  }
  return consultation;
}

export async function operatorConsultationList(
  dependencies: Dependencies,
  actor: Actor,
): Promise<OperatorConsultationSummary[]> {
  actorRequireSuperAdmin(actor);
  return dependencies.operatorConsultations.listWaiting();
}

export async function operatorConsultationFind(
  dependencies: Dependencies,
  actor: Actor,
  id: string,
): Promise<OperatorConsultationDetail> {
  actorRequireSuperAdmin(actor);
  const consultation = await dependencies.operatorConsultations.findDetail(id);
  if (!consultation) {
    throw new DomainError("not_found", "相談が見つかりません");
  }
  return consultation;
}

export async function operatorConsultationMessageCreate(
  dependencies: Dependencies,
  actor: Actor,
  id: string,
  body: string,
): Promise<void> {
  actorRequireSuperAdmin(actor);
  const trimmedBody = body.trim();
  if (!trimmedBody) invalid();
  await operatorConsultationRequireOpen(dependencies, id);
  await dependencies.operatorConsultations.appendOperatorMessage(id, {
    id: crypto.randomUUID(),
    body: trimmedBody,
    createdAt: new Date().toISOString(),
  });
}

export async function operatorConsultationAnswer(
  dependencies: Dependencies,
  actor: Actor,
  id: string,
  input: Pick<
    OperatorConsultationAnswerInput,
    "body" | "decision" | "customerQuestion"
  >,
): Promise<void> {
  actorRequireSuperAdmin(actor);
  const body = input.body.trim();
  const question = input.customerQuestion;
  if (input.decision === "proceed") {
    if (!body || question !== null) invalid();
  } else if (input.decision === "ask_customer") {
    if (
      question === null ||
      !question.body.trim() ||
      question.options.length < 2 ||
      question.options.some(
        (option) => !option.label.trim() || !option.consequence.trim(),
      )
    ) {
      invalid();
    }
  } else {
    invalid();
  }
  await operatorConsultationRequireOpen(dependencies, id);
  const answerExecutor = (
    dependencies as Dependencies & {
      operatorConsultationAnswers?: {
        execute(input: OperatorConsultationAnswerInput): Promise<void>;
      } | null;
    }
  ).operatorConsultationAnswers;
  if (!answerExecutor) {
    throw new DomainError("unavailable", "この操作はまだ利用できません");
  }
  await answerExecutor.execute({
    actor,
    operatorConsultationId: id,
    body,
    decision: input.decision,
    customerQuestion: question,
  });
}

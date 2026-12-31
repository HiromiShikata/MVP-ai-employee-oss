import type {
  OperatorConsultationDetail,
  OperatorConsultationReason,
} from "../../../domain/entity/operatorConsultationView";

export type {
  OperatorConsultationSummary,
  OperatorConsultationThreadMessage,
} from "../../../domain/entity/operatorConsultationView";
export type OperatorConsultationCustomerQuestion = {
  body: string;
  options: { label: string; consequence: string }[];
};

export type OperatorConsultationView = OperatorConsultationDetail & {
  answerAvailable: boolean;
};

const REASON_LABELS: Record<OperatorConsultationReason, string> = {
  repeatedStepFailure: "同じ工程が3回失敗",
  ambiguousRequest: "頼みが2通りに読める",
  decisionNeeded: "判断が必要",
  overEstimate: "見込みを超過",
  repeatedCheckFailure: "検査に繰り返し不合格",
  sourceMissing: "資料に根拠がない",
};

export function consultationReasonLabel(
  reason: OperatorConsultationReason,
): string {
  return REASON_LABELS[reason];
}

export function consultationWaitingTime(createdAt: string, now: Date): string {
  const minutes = Math.max(
    0,
    Math.floor((now.getTime() - new Date(createdAt).getTime()) / 60000),
  );
  return minutes < 60
    ? `${minutes}分`
    : `${Math.floor(minutes / 60)}時間${minutes % 60}分`;
}

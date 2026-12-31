export const OPERATOR_CONSULTATION_REASONS = [
  "repeatedStepFailure",
  "ambiguousRequest",
  "decisionNeeded",
  "overEstimate",
  "repeatedCheckFailure",
  "sourceMissing",
] as const;

export type OperatorConsultationReason =
  (typeof OPERATOR_CONSULTATION_REASONS)[number];

export type OperatorConsultation = {
  id: string;
  tenantId: string;
  taskId: string;
  reason: OperatorConsultationReason;
  status: "open" | "answered";
  createdAt: string;
};

export const OPERATOR_CONSULTATION_MESSAGE_AUTHORS = [
  "employee",
  "operator",
] as const;

export type OperatorConsultationMessageAuthor =
  (typeof OPERATOR_CONSULTATION_MESSAGE_AUTHORS)[number];

export type OperatorConsultationMessage = {
  id: string;
  tenantId: string;
  operatorConsultationId: string;
  author: OperatorConsultationMessageAuthor;
  body: string;
  createdAt: string;
};

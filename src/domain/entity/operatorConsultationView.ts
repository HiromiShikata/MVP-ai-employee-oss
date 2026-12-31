export type OperatorConsultationReason =
  | "repeatedStepFailure"
  | "ambiguousRequest"
  | "decisionNeeded"
  | "overEstimate"
  | "repeatedCheckFailure"
  | "sourceMissing";

export type OperatorConsultationSummary = {
  id: string;
  tenantName: string;
  occupationName: string;
  taskTitle: string;
  reason: OperatorConsultationReason | null;
  createdAt: string;
};

export type OperatorConsultationThreadMessage = {
  id: string;
  author: "employee" | "operator";
  body: string;
  createdAt: string;
};

export type OperatorConsultationDetail = OperatorConsultationSummary & {
  status: "open" | "answered";
  messages: OperatorConsultationThreadMessage[];
};

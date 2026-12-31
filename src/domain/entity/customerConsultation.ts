export type CustomerConsultationAnswer =
  | { kind: "option"; optionId: string; answeredAt: string }
  | { kind: "text"; text: string; answeredAt: string };
export type CustomerConsultation = {
  id: string;
  tenantId: string;
  taskId: string;
  question?: string;
  answer?: CustomerConsultationAnswer | null;
  operatorConsultationId?: string;
  body?: string;
  status?: "open" | "answered";
  createdAt: string;
};
export const CUSTOMER_CONSULTATION_TEXT_MAX_LENGTH = 2000;

import type {
  OperatorConsultationDetail,
  OperatorConsultationSummary,
} from "../../../entity/operatorConsultationView";

export interface OperatorConsultationRepository {
  listWaiting(): Promise<OperatorConsultationSummary[]>;
  findDetail(id: string): Promise<OperatorConsultationDetail | null>;
  appendOperatorMessage(
    consultationId: string,
    message: { id: string; body: string; createdAt: string },
  ): Promise<void>;
}

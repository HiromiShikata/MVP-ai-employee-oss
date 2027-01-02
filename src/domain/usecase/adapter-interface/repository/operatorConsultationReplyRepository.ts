import type { OperatorConsultationMessage } from "../../../entity/operatorConsultation";

export type PendingOperatorConsultation = {
  id: string;
  tenantId: string;
  latestMessage: OperatorConsultationMessage;
};

export interface OperatorConsultationReplyRepository {
  listPendingOperatorReplies(): Promise<PendingOperatorConsultation[]>;
  claimOperatorReply(
    id: string,
    token: string,
    claimedAt: string,
  ): Promise<boolean>;
  insertEmployeeReply(
    consultationId: string,
    message: OperatorConsultationMessage,
    token: string,
  ): Promise<boolean>;
  releaseOperatorReply(id: string, token: string): Promise<void>;
}

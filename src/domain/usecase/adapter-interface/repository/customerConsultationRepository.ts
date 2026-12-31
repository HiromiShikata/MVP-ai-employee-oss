import type {
  CustomerConsultation,
  CustomerConsultationAnswer,
} from "../../../entity/customerConsultation";
import type { CustomerConsultationOption } from "../../../entity/customerConsultationOption";

export type CustomerConsultationDetail = {
  consultation: CustomerConsultation;
  options: CustomerConsultationOption[];
};

export interface CustomerConsultationRepository {
  countOpen(input: {
    tenantId: string;
    organizationIds: string[] | null;
  }): Promise<number>;
  findById(
    tenantId: string,
    id: string,
  ): Promise<CustomerConsultationDetail | null>;
  recordAnswerIfUnanswered(
    tenantId: string,
    id: string,
    answer: CustomerConsultationAnswer,
  ): Promise<boolean>;
}

export type CustomerConsultationInboxEntry = {
  id: string;
  taskId: string;
  taskTitle: string;
  question: string;
  employeeName: string;
  occupationName: string;
  employeeId?: string;
  employeePhotoKey?: string | null;
  answeredAt: string | null;
  createdAt: string;
  expectedFinishAt: string | null;
  estimatedMinutes?: number | null;
  startedAt?: string | null;
};

export interface CustomerConsultationInboxRepository {
  list(criteria: {
    tenantId: string;
    organizationIds: string[] | null;
    limit: number;
    offset: number;
  }): Promise<{ items: CustomerConsultationInboxEntry[]; total: number }>;
}

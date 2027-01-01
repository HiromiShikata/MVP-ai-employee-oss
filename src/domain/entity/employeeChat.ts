export type EmployeeChat = {
  id: string;
  tenantId: string;
  employeeId: string;
  organizationId: string;
  title: string;
  externalChannelId: string | null;
  directUserId: string | null;
  createdAt: string;
};

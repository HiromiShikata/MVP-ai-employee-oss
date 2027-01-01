export type EmployeeChatMessageSenderKind = "user" | "employee";

export type EmployeeChatMessage = {
  id: string;
  tenantId: string;
  employeeChatId: string;
  senderKind: EmployeeChatMessageSenderKind;
  externalServiceId: string | null;
  externalMessageId: string | null;
  externalThreadId: string | null;
  externalSenderId: string | null;
  senderUserId: string | null;
  body: string;
  taskId: string | null;
  createdAt: string;
};

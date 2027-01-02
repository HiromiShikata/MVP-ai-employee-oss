import type { EmployeeChat } from "./employeeChat";

export function employeeChatReadable(input: {
  chat: Pick<EmployeeChat, "directUserId" | "organizationId">;
  readerUserId: string;
  organizationVisible: (organizationId: string) => boolean;
}): boolean {
  if (input.chat.directUserId !== null) {
    return input.chat.directUserId === input.readerUserId;
  }
  return input.organizationVisible(input.chat.organizationId);
}

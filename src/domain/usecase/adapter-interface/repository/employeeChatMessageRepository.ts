import type { EmployeeChatMessage } from "../../../entity/employeeChatMessage";

export interface EmployeeChatMessageRepository {
  claimForResponse(
    message: EmployeeChatMessage,
    now: string,
    claimUntil: string,
  ): Promise<"claimed" | "completed" | "in_progress">;
  releaseResponseClaim(tenantId: string, messageId: string): Promise<void>;
  completeResponse(tenantId: string, messageId: string): Promise<void>;
  listByChat(
    tenantId: string,
    chatId: string,
    limit: number,
  ): Promise<EmployeeChatMessage[]>;
  findById(
    tenantId: string,
    messageId: string,
  ): Promise<EmployeeChatMessage | null>;
  findByExternalMessageId(
    tenantId: string,
    chatId: string,
    externalMessageId: string,
  ): Promise<EmployeeChatMessage | null>;
  listEmployeeExternalMessageIds(
    tenantId: string,
    chatId: string,
  ): Promise<string[]>;
  insert(message: EmployeeChatMessage): Promise<boolean>;
  setTaskId(tenantId: string, messageId: string, taskId: string): Promise<void>;
}

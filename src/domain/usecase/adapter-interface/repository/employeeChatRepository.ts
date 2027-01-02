import type { EmployeeChat } from "../../../entity/employeeChat";

export interface EmployeeChatRepository {
  findById(tenantId: string, chatId: string): Promise<EmployeeChat | null>;
  findByExternalChannel(
    tenantId: string,
    externalChannelId: string,
    employeeId?: string,
  ): Promise<EmployeeChat | null>;
  listDirectByEmployee(
    tenantId: string,
    employeeId: string,
  ): Promise<EmployeeChat[]>;
  listByEmployee(tenantId: string, employeeId: string): Promise<EmployeeChat[]>;
  listByTenant(tenantId: string): Promise<EmployeeChat[]>;
  findDirect(
    tenantId: string,
    employeeId: string,
    userId: string,
  ): Promise<EmployeeChat | null>;
  setExternalChannel(
    tenantId: string,
    chatId: string,
    externalChannelId: string,
  ): Promise<void>;
  create(chat: EmployeeChat): Promise<boolean>;
}

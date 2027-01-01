import type {
  EmployeeExternalServiceAccount,
  EmployeeExternalServiceAccountCredential,
} from "../../../entity/employeeExternalServiceAccount";
import type { EmployeeExternalServiceAccountTarget } from "../../../entity/employeeExternalServiceAccountTarget";

export interface EmployeeExternalServiceAccountRepository {
  enqueueBackfill: (input: {
    id: string;
    tenantId: string;
    accountId: string;
    channelId: string;
    disconnectedAt: string;
    createdAt: string;
  }) => Promise<void>;
  listPendingBackfills: () => Promise<
    {
      id: string;
      tenantId: string;
      accountId: string;
      channelId: string;
      disconnectedAt: string;
    }[]
  >;
  completeBackfill: (id: string) => Promise<void>;
  listByEmployee(
    tenantId: string,
    employeeId: string,
  ): Promise<EmployeeExternalServiceAccount[]>;
  findById(
    tenantId: string,
    accountId: string,
  ): Promise<EmployeeExternalServiceAccount | null>;
  listConnectedByTargetChannel(
    tenantId: string,
    externalServiceId: string,
    channelId: string,
  ): Promise<EmployeeExternalServiceAccount[]>;
  findByEmployeeAndService(
    tenantId: string,
    employeeId: string,
    externalServiceId: string,
  ): Promise<EmployeeExternalServiceAccount | null>;
  findConnectedByExternalUserId(
    externalServiceId: string,
    externalUserId: string,
  ): Promise<EmployeeExternalServiceAccount | null>;
  save(account: EmployeeExternalServiceAccount): Promise<void>;
  findCredential(
    tenantId: string,
    accountId: string,
  ): Promise<EmployeeExternalServiceAccountCredential | null>;
  saveCredential(
    credential: EmployeeExternalServiceAccountCredential,
  ): Promise<void>;
  listTargets(
    tenantId: string,
    accountId: string,
  ): Promise<EmployeeExternalServiceAccountTarget[]>;
  replaceTargets(
    tenantId: string,
    accountId: string,
    targets: EmployeeExternalServiceAccountTarget[],
  ): Promise<void>;
}

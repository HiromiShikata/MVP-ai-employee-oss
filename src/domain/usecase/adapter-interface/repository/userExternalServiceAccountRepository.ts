import type { UserExternalServiceAccount } from "../../../entity/userExternalServiceAccount";

export interface UserExternalServiceAccountRepository {
  findByExternalUser(
    externalServiceId: string,
    externalUserId: string,
  ): Promise<UserExternalServiceAccount | null>;
  findByUser(
    tenantId: string,
    userId: string,
    externalServiceId: string,
  ): Promise<UserExternalServiceAccount | null>;
  create(account: UserExternalServiceAccount): Promise<boolean>;
}

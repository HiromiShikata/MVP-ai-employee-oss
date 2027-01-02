import type { UserExternalServiceAccount } from "../../../domain/entity/userExternalServiceAccount";
import type { UserExternalServiceAccountRepository } from "../../../domain/usecase/adapter-interface/repository/userExternalServiceAccountRepository";

const SELECT_LINK = `SELECT id, tenant_id AS tenantId, user_id AS userId, external_service_id AS externalServiceId,
  external_user_id AS externalUserId, linked_at AS linkedAt FROM user_external_service_accounts`;

export class D1UserExternalServiceAccountRepository
  implements UserExternalServiceAccountRepository
{
  constructor(private readonly database: D1Database) {}

  async findByExternalUser(
    externalServiceId: string,
    externalUserId: string,
  ): Promise<UserExternalServiceAccount | null> {
    return this.database
      .prepare(
        `${SELECT_LINK} WHERE external_service_id = ? AND external_user_id = ?`,
      )
      .bind(externalServiceId, externalUserId)
      .first<UserExternalServiceAccount>();
  }

  async findByUser(
    tenantId: string,
    userId: string,
    externalServiceId: string,
  ): Promise<UserExternalServiceAccount | null> {
    return this.database
      .prepare(
        `${SELECT_LINK} WHERE tenant_id = ? AND user_id = ? AND external_service_id = ?`,
      )
      .bind(tenantId, userId, externalServiceId)
      .first<UserExternalServiceAccount>();
  }

  async create(account: UserExternalServiceAccount): Promise<boolean> {
    const result = await this.database
      .prepare(
        "INSERT OR IGNORE INTO user_external_service_accounts (id, tenant_id, user_id, external_service_id, status, external_user_id, linked_at) VALUES (?, ?, ?, ?, 'linked', ?, ?)",
      )
      .bind(
        account.id,
        account.tenantId,
        account.userId,
        account.externalServiceId,
        account.externalUserId,
        account.linkedAt,
      )
      .run();
    return result.meta.changes === 1;
  }
}

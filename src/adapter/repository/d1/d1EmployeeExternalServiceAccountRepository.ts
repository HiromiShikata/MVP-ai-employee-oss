import type {
  EmployeeExternalServiceAccount,
  EmployeeExternalServiceAccountCredential,
} from "../../../domain/entity/employeeExternalServiceAccount";
import type { EmployeeExternalServiceAccountTarget } from "../../../domain/entity/employeeExternalServiceAccountTarget";
import type { EmployeeExternalServiceAccountRepository } from "../../../domain/usecase/adapter-interface/repository/employeeExternalServiceAccountRepository";

type AccountRow = Omit<EmployeeExternalServiceAccount, "status"> & {
  status: string;
};

const SELECT_ACCOUNT = `SELECT id, tenant_id AS tenantId, employee_id AS employeeId, external_service_id AS externalServiceId,
  external_user_id AS externalUserId, display_name AS displayName, status, disconnect_reason AS disconnectReason,
  connected_at AS connectedAt, disconnected_at AS disconnectedAt, created_at AS createdAt
  FROM employee_external_service_accounts`;

const toAccount = (row: AccountRow): EmployeeExternalServiceAccount => ({
  ...row,
  status: row.status === "connected" ? "connected" : "disconnected",
});

export class D1EmployeeExternalServiceAccountRepository
  implements EmployeeExternalServiceAccountRepository
{
  constructor(private readonly database: D1Database) {}

  async enqueueBackfill(input: {
    id: string;
    tenantId: string;
    accountId: string;
    channelId: string;
    disconnectedAt: string;
    createdAt: string;
  }): Promise<void> {
    await this.database
      .prepare(
        "INSERT OR IGNORE INTO employee_chat_backfills (id, tenant_id, account_id, channel_id, disconnected_at, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(
        input.id,
        input.tenantId,
        input.accountId,
        input.channelId,
        input.disconnectedAt,
        input.createdAt,
      )
      .run();
  }

  async listPendingBackfills(): Promise<
    {
      id: string;
      tenantId: string;
      accountId: string;
      channelId: string;
      disconnectedAt: string;
    }[]
  > {
    return (
      await this.database
        .prepare(
          "SELECT id, tenant_id AS tenantId, account_id AS accountId, channel_id AS channelId, disconnected_at AS disconnectedAt FROM employee_chat_backfills WHERE completed_at IS NULL ORDER BY created_at, id",
        )
        .all()
    ).results as {
      id: string;
      tenantId: string;
      accountId: string;
      channelId: string;
      disconnectedAt: string;
    }[];
  }

  async completeBackfill(id: string): Promise<void> {
    await this.database
      .prepare(
        "UPDATE employee_chat_backfills SET completed_at = ? WHERE id = ? AND completed_at IS NULL",
      )
      .bind(new Date().toISOString(), id)
      .run();
  }

  async listByEmployee(
    tenantId: string,
    employeeId: string,
  ): Promise<EmployeeExternalServiceAccount[]> {
    const rows = await this.database
      .prepare(
        `${SELECT_ACCOUNT} WHERE tenant_id = ? AND employee_id = ? ORDER BY created_at, id`,
      )
      .bind(tenantId, employeeId)
      .all<AccountRow>();
    return rows.results.map(toAccount);
  }

  async findById(
    tenantId: string,
    accountId: string,
  ): Promise<EmployeeExternalServiceAccount | null> {
    const row = await this.database
      .prepare(`${SELECT_ACCOUNT} WHERE tenant_id = ? AND id = ?`)
      .bind(tenantId, accountId)
      .first<AccountRow>();
    return row ? toAccount(row) : null;
  }

  async findByEmployeeAndService(
    tenantId: string,
    employeeId: string,
    externalServiceId: string,
  ): Promise<EmployeeExternalServiceAccount | null> {
    const row = await this.database
      .prepare(
        `${SELECT_ACCOUNT} WHERE tenant_id = ? AND employee_id = ? AND external_service_id = ?`,
      )
      .bind(tenantId, employeeId, externalServiceId)
      .first<AccountRow>();
    return row ? toAccount(row) : null;
  }

  async findConnectedByExternalUserId(
    externalServiceId: string,
    externalUserId: string,
  ): Promise<EmployeeExternalServiceAccount | null> {
    const row = await this.database
      .prepare(
        `${SELECT_ACCOUNT} WHERE external_service_id = ? AND external_user_id = ? AND status = 'connected' LIMIT 1`,
      )
      .bind(externalServiceId, externalUserId)
      .first<AccountRow>();
    return row ? toAccount(row) : null;
  }

  async listConnectedByTargetChannel(
    tenantId: string,
    externalServiceId: string,
    channelId: string,
  ): Promise<EmployeeExternalServiceAccount[]> {
    const rows = await this.database
      .prepare(
        `${SELECT_ACCOUNT} WHERE tenant_id = ? AND external_service_id = ? AND status = 'connected' AND id IN (SELECT account_id FROM employee_external_service_account_targets WHERE tenant_id = ? AND target = ?)`,
      )
      .bind(tenantId, externalServiceId, tenantId, channelId)
      .all<AccountRow>();
    return rows.results.map(toAccount);
  }

  async save(account: EmployeeExternalServiceAccount): Promise<void> {
    await this.database
      .prepare(
        `INSERT INTO employee_external_service_accounts (id, tenant_id, employee_id, external_service_id, status, external_user_id, display_name, connected_at, disconnected_at, disconnect_reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, external_user_id = excluded.external_user_id,
           display_name = excluded.display_name, connected_at = excluded.connected_at,
           disconnected_at = excluded.disconnected_at, disconnect_reason = excluded.disconnect_reason`,
      )
      .bind(
        account.id,
        account.tenantId,
        account.employeeId,
        account.externalServiceId,
        account.status,
        account.externalUserId,
        account.displayName,
        account.connectedAt,
        account.disconnectedAt,
        account.disconnectReason,
        account.createdAt,
      )
      .run();
  }

  async findCredential(
    tenantId: string,
    accountId: string,
  ): Promise<EmployeeExternalServiceAccountCredential | null> {
    return this.database
      .prepare(
        `SELECT id AS accountId, tenant_id AS tenantId, access_token_ciphertext AS accessTokenCiphertext,
         refresh_token_ciphertext AS refreshTokenCiphertext, access_token_expires_at AS accessTokenExpiresAt
         FROM employee_external_service_accounts WHERE tenant_id = ? AND id = ? AND access_token_ciphertext IS NOT NULL`,
      )
      .bind(tenantId, accountId)
      .first<EmployeeExternalServiceAccountCredential>();
  }

  async saveCredential(
    credential: EmployeeExternalServiceAccountCredential,
  ): Promise<void> {
    await this.database
      .prepare(
        "UPDATE employee_external_service_accounts SET access_token_ciphertext = ?, refresh_token_ciphertext = ?, access_token_expires_at = ? WHERE tenant_id = ? AND id = ?",
      )
      .bind(
        credential.accessTokenCiphertext,
        credential.refreshTokenCiphertext,
        credential.accessTokenExpiresAt,
        credential.tenantId,
        credential.accountId,
      )
      .run();
  }

  async listTargets(
    tenantId: string,
    accountId: string,
  ): Promise<EmployeeExternalServiceAccountTarget[]> {
    const rows = await this.database
      .prepare(
        `SELECT id, tenant_id AS tenantId, account_id AS accountId, target AS externalChannelId,
         external_channel_name AS externalChannelName, organization_id AS organizationId, created_at AS createdAt
         FROM employee_external_service_account_targets WHERE tenant_id = ? AND account_id = ? ORDER BY created_at, id`,
      )
      .bind(tenantId, accountId)
      .all<EmployeeExternalServiceAccountTarget>();
    return rows.results;
  }

  async replaceTargets(
    tenantId: string,
    accountId: string,
    targets: EmployeeExternalServiceAccountTarget[],
  ): Promise<void> {
    const statements = [
      this.database
        .prepare(
          "DELETE FROM employee_external_service_account_targets WHERE tenant_id = ? AND account_id = ?",
        )
        .bind(tenantId, accountId),
      ...targets.map((target) =>
        this.database
          .prepare(
            "INSERT INTO employee_external_service_account_targets (id, tenant_id, account_id, target, external_channel_name, organization_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            target.id,
            target.tenantId,
            target.accountId,
            target.externalChannelId,
            target.externalChannelName,
            target.organizationId,
            target.createdAt,
          ),
      ),
    ];
    await this.database.batch(statements);
  }
}

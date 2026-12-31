import type { TwoFactorCredential } from "../../../domain/entity/twoFactorCredential";
import { twoFactorCredentialAfterFailure } from "../../../domain/entity/twoFactorCredential";
import type { TwoFactorCredentialRepository } from "../../../domain/usecase/adapter-interface/repository/twoFactorCredentialRepository";

type Row = {
  user_id: string;
  sealed_secret: string;
  enabled_at: string | null;
  last_used_time_step: number | null;
  failed_attempt_count: number;
  locked_until: string | null;
  created_at: string;
};

const toCredential = (row: Row): TwoFactorCredential => ({
  userId: row.user_id,
  sealedSecret: { ciphertext: row.sealed_secret },
  enabledAt: row.enabled_at,
  lastUsedTimeStep: row.last_used_time_step,
  failedAttemptCount: row.failed_attempt_count,
  lockedUntil: row.locked_until,
  createdAt: row.created_at,
});

export class D1TwoFactorCredentialRepository
  implements TwoFactorCredentialRepository
{
  constructor(private readonly database: D1Database) {}

  async findByUserId(userId: string): Promise<TwoFactorCredential | null> {
    const row = await this.database
      .prepare("SELECT * FROM two_factor_credentials WHERE user_id = ?")
      .bind(userId)
      .first<Row>();
    return row ? toCredential(row) : null;
  }

  async save(credential: TwoFactorCredential): Promise<void> {
    const user = await this.database
      .prepare("SELECT tenant_id FROM users WHERE id = ?")
      .bind(credential.userId)
      .first<{ tenant_id: string | null }>();
    await this.database
      .prepare(`INSERT INTO two_factor_credentials
      (user_id, tenant_id, sealed_secret, enabled_at, last_used_time_step, failed_attempt_count, locked_until, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET sealed_secret=excluded.sealed_secret, enabled_at=excluded.enabled_at,
      last_used_time_step=excluded.last_used_time_step, failed_attempt_count=excluded.failed_attempt_count,
      locked_until=excluded.locked_until`)
      .bind(
        credential.userId,
        user?.tenant_id ?? null,
        credential.sealedSecret.ciphertext,
        credential.enabledAt,
        credential.lastUsedTimeStep,
        credential.failedAttemptCount,
        credential.lockedUntil,
        credential.createdAt,
      )
      .run();
  }

  async tryAcceptTimeStep(userId: string, timeStep: number): Promise<boolean> {
    const result = await this.database
      .prepare(`UPDATE two_factor_credentials
      SET last_used_time_step = ?, failed_attempt_count = 0, locked_until = NULL
      WHERE user_id = ? AND (last_used_time_step IS NULL OR last_used_time_step < ?)
      AND (locked_until IS NULL OR locked_until <= ?)`)
      .bind(timeStep, userId, timeStep, new Date().toISOString())
      .run();
    return result.meta.changes === 1;
  }

  async recordFailure(userId: string, now: Date): Promise<number> {
    const credential = await this.findByUserId(userId);
    if (!credential) return 0;
    const updated = twoFactorCredentialAfterFailure(credential, now);
    await this.database
      .prepare(
        "UPDATE two_factor_credentials SET failed_attempt_count = ?, locked_until = ? WHERE user_id = ?",
      )
      .bind(updated.failedAttemptCount, updated.lockedUntil, userId)
      .run();
    return updated.failedAttemptCount;
  }

  async resetFailures(userId: string): Promise<void> {
    await this.database
      .prepare(
        "UPDATE two_factor_credentials SET failed_attempt_count = 0, locked_until = NULL WHERE user_id = ?",
      )
      .bind(userId)
      .run();
  }

  async delete(userId: string): Promise<void> {
    await this.database.batch([
      this.database
        .prepare("DELETE FROM two_factor_recovery_codes WHERE user_id = ?")
        .bind(userId),
      this.database
        .prepare("DELETE FROM two_factor_credentials WHERE user_id = ?")
        .bind(userId),
    ]);
  }
}

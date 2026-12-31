import type { ExternalServiceOAuthState } from "../../../domain/entity/externalServiceOAuthState";
import type { ExternalServiceOAuthStateRepository } from "../../../domain/usecase/adapter-interface/repository/externalServiceOAuthStateRepository";

export class D1ExternalServiceOAuthStateRepository
  implements ExternalServiceOAuthStateRepository
{
  constructor(private readonly database: D1Database) {}

  async create(state: ExternalServiceOAuthState): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO external_service_oauth_states (state_hash, tenant_id, purpose, external_service_id, employee_id, actor_user_id, expires_at, consumed_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)",
      )
      .bind(
        state.stateHash,
        state.tenantId,
        state.purpose,
        state.externalServiceId,
        state.employeeId,
        state.actorUserId,
        state.expiresAt,
        state.createdAt,
      )
      .run();
  }

  async consume(
    stateHash: string,
    consumedAt: string,
    nowIso: string,
  ): Promise<ExternalServiceOAuthState | null> {
    const updated = await this.database
      .prepare(
        "UPDATE external_service_oauth_states SET consumed_at = ? WHERE state_hash = ? AND consumed_at IS NULL AND expires_at > ? RETURNING state_hash AS stateHash, tenant_id AS tenantId, purpose, external_service_id AS externalServiceId, employee_id AS employeeId, actor_user_id AS actorUserId, expires_at AS expiresAt, consumed_at AS consumedAt, created_at AS createdAt",
      )
      .bind(consumedAt, stateHash, nowIso)
      .first<ExternalServiceOAuthState>();
    return updated;
  }
}

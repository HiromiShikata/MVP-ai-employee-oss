import type { ExternalServiceOAuthState } from "../../../entity/externalServiceOAuthState";

export interface ExternalServiceOAuthStateRepository {
  create(state: ExternalServiceOAuthState): Promise<void>;
  consume(
    stateHash: string,
    consumedAt: string,
    nowIso: string,
  ): Promise<ExternalServiceOAuthState | null>;
}

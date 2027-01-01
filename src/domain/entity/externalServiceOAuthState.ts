export type ExternalServiceOAuthPurpose = "employee_account" | "user_identity";

export type ExternalServiceOAuthState = {
  stateHash: string;
  tenantId: string;
  purpose: ExternalServiceOAuthPurpose;
  externalServiceId: string;
  employeeId: string | null;
  actorUserId: string;
  expiresAt: string;
  consumedAt: string | null;
  createdAt: string;
};

export const oauthStateIsUsable = (
  state: ExternalServiceOAuthState,
  nowIso: string,
): boolean => state.consumedAt === null && state.expiresAt > nowIso;

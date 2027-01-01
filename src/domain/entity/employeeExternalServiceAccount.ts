export const EXTERNAL_SERVICE_ACCOUNT_DISCONNECT_REASONS = [
  "token_expired",
  "token_revoked",
  "refresh_failed",
] as const;
export type ExternalServiceAccountDisconnectReason =
  (typeof EXTERNAL_SERVICE_ACCOUNT_DISCONNECT_REASONS)[number];

export type EmployeeExternalServiceAccount = {
  id: string;
  tenantId: string;
  employeeId: string;
  externalServiceId: string;
  externalUserId: string;
  displayName: string;
  status: "connected" | "disconnected";
  disconnectReason: ExternalServiceAccountDisconnectReason | null;
  connectedAt: string;
  disconnectedAt: string | null;
  createdAt: string;
};

export type EmployeeExternalServiceAccountCredential = {
  accountId: string;
  tenantId: string;
  accessTokenCiphertext: string;
  refreshTokenCiphertext: string | null;
  accessTokenExpiresAt: string | null;
};

export const isAccessTokenFresh = (
  expiresAt: string | null,
  nowIso: string,
  marginMilliseconds: number,
): boolean => {
  if (expiresAt === null) return true;
  return Date.parse(expiresAt) - Date.parse(nowIso) > marginMilliseconds;
};

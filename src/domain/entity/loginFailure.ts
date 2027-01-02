export const LOGIN_FAILURE_WINDOW_MILLISECONDS = 15 * 60 * 1000;
export const LOGIN_FAILURE_LIMIT_PER_ACCOUNT = 10;
export const LOGIN_FAILURE_LIMIT_PER_SOURCE = 50;

export function loginFailureAccountKey(normalizedEmail: string): string {
  return `account:${normalizedEmail}`;
}

export function loginFailureLimits(
  normalizedEmail: string,
  clientAddress: string | null,
): { scopeKey: string; limit: number }[] {
  const limits = [
    {
      scopeKey: loginFailureAccountKey(normalizedEmail),
      limit: LOGIN_FAILURE_LIMIT_PER_ACCOUNT,
    },
  ];
  if (clientAddress !== null) {
    limits.push({
      scopeKey: `source:${clientAddress}`,
      limit: LOGIN_FAILURE_LIMIT_PER_SOURCE,
    });
  }
  return limits;
}

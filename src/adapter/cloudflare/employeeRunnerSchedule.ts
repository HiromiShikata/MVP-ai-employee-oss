export const RETRY_DELAY_MS = 60_000;
export const WATCHDOG_MS_DEFAULT = 120_000;

export function watchdogMsOf(configured: string | undefined): number {
  const value = Number(configured ?? WATCHDOG_MS_DEFAULT);
  return Number.isFinite(value) && value > 0 ? value : WATCHDOG_MS_DEFAULT;
}

export function nextAlarmDelayMsAfterRun(input: {
  failed: boolean;
  wakeRequested: boolean;
}): number | null {
  if (input.failed) {
    return RETRY_DELAY_MS;
  }
  return input.wakeRequested ? 0 : null;
}

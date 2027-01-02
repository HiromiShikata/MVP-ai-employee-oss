export const AI_COST_LIMIT_ENV_NAME = "AI_COST_LIMIT_YEN";

export function parseAiCostLimitYen(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === "") return null;
  if (!/^\d+$/.test(raw) || Number(raw) <= 0) {
    throw new Error(`${AI_COST_LIMIT_ENV_NAME} は正の整数で指定してください`);
  }
  return Number(raw);
}

export function isAiCostLimitReached(input: {
  limitYen: number | null;
  recordedCostYen: number;
}): boolean {
  return input.limitYen !== null && input.recordedCostYen >= input.limitYen;
}

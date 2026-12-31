export type EmployeeAiTierPrice = {
  input: number;
  cachedInput: number;
  output: number;
};

export type EmployeeAiPrice = {
  shortContextLimitTokens: number;
  short: EmployeeAiTierPrice;
  long: EmployeeAiTierPrice;
};

export type EmployeeAiUsageTokens = {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
};

export function employeeAiCostYenOf(
  usage: EmployeeAiUsageTokens,
  price: EmployeeAiPrice | null,
): number {
  if (price === null) {
    return 0;
  }
  const tier =
    usage.inputTokens <= price.shortContextLimitTokens
      ? price.short
      : price.long;
  const uncachedInputTokens = usage.inputTokens - usage.cachedInputTokens;
  return Math.ceil(
    (uncachedInputTokens * tier.input +
      usage.cachedInputTokens * tier.cachedInput +
      usage.outputTokens * tier.output) /
      1_000_000,
  );
}

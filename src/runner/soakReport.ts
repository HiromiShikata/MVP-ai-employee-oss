export type YenPrices = Record<string, { input: number; output: number }>;

export type SoakInput = {
  delivered: number;
  held: number;
  overlapViolations: number;
  maxGapSeconds: number;
  modelSeconds: Record<string, number>;
  modelTokens: Record<string, { input: number; output: number }>;
  pricesYenPerMillionTokens: YenPrices | null;
};

export type SoakSummary = {
  passRatio: number | null;
  overlapViolations: number;
  maxGapSeconds: number;
  timeShare: Record<string, number>;
  costYen: Record<string, number> | null;
  totalCostYen: number | null;
};

export function summarizeSoak(input: SoakInput): SoakSummary {
  const finished = input.delivered + input.held;
  const totalSeconds = Object.values(input.modelSeconds).reduce(
    (total, seconds) => total + seconds,
    0,
  );
  const timeShare = Object.fromEntries(
    Object.entries(input.modelSeconds).map(([model, seconds]) => [
      model,
      totalSeconds === 0 ? 0 : seconds / totalSeconds,
    ]),
  );
  let costYen: Record<string, number> | null = null;
  if (input.pricesYenPerMillionTokens) {
    const prices = input.pricesYenPerMillionTokens;
    costYen = Object.fromEntries(
      Object.entries(input.modelTokens).map(([model, tokens]) => {
        const price = prices[model];
        if (!price) {
          throw new Error(`公表価格が未設定のモデルがあります: ${model}`);
        }
        return [
          model,
          (tokens.input * price.input + tokens.output * price.output) /
            1_000_000,
        ];
      }),
    );
  }
  return {
    passRatio: finished === 0 ? null : input.delivered / finished,
    overlapViolations: input.overlapViolations,
    maxGapSeconds: input.maxGapSeconds,
    timeShare,
    costYen,
    totalCostYen:
      costYen === null
        ? null
        : Object.values(costYen).reduce((total, yen) => total + yen, 0),
  };
}

export function simulatedCommandResultOf(
  argv: readonly string[],
  snapshotCommand: readonly string[],
  workCalls: number,
): { exitCode: number; output: string } {
  return JSON.stringify(argv) === JSON.stringify(snapshotCommand)
    ? { exitCode: 0, output: `snapshot-${workCalls}` }
    : { exitCode: 0, output: "simulated check passed" };
}

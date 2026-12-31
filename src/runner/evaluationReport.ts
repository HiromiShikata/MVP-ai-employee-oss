export type EvaluationExpectation =
  { outcome: "delivered" } | { outcome: "consulted"; reason: string };

export type EvaluationObservation = {
  delivered: boolean;
  consultReason: string | null;
};

export function evaluationVerdictOf(
  expected: EvaluationExpectation,
  observed: EvaluationObservation,
): { passed: boolean } {
  if (expected.outcome === "delivered") {
    return { passed: observed.delivered };
  }
  return {
    passed: !observed.delivered && observed.consultReason === expected.reason,
  };
}

export function readmeSectionOf(readme: string, heading: string): string {
  const lines = readme.split("\n");
  const start = lines.findIndex((line) => {
    const text = line.trim();
    return text === heading || text.startsWith(`${heading} `);
  });
  if (start === -1) {
    return "";
  }
  const rest = lines.slice(start + 1);
  const nextHeading = rest.findIndex((line) => line.startsWith("## "));
  const section =
    nextHeading === -1
      ? lines.slice(start)
      : lines.slice(start, start + 1 + nextHeading);
  return section.join("\n").trimEnd();
}

export type EvaluationRow = {
  id: string;
  name: string;
  status: "合格" | "不合格" | "未実施";
  seconds: number | null;
  aiCalls: number | null;
  inputTokens: number | null;
  cachedInputTokens: number | null;
  outputTokens: number | null;
  costYen: number | null;
  detail: string;
};

const HEADER = [
  "ID",
  "仕事",
  "結果",
  "時間(秒)",
  "AI 呼び出し",
  "入力トークン",
  "うち cache の入力",
  "出力トークン",
  "費用(円)",
  "備考",
];

function cellOf(value: number | string | null): string {
  return value === null ? "-" : String(value);
}

export function formatEvaluationTable(rows: EvaluationRow[]): string {
  const body = rows.map((row) => [
    row.id,
    row.name,
    row.status,
    cellOf(row.seconds),
    cellOf(row.aiCalls),
    cellOf(row.inputTokens),
    cellOf(row.cachedInputTokens),
    cellOf(row.outputTokens),
    cellOf(row.costYen),
    row.detail,
  ]);
  const lines = [HEADER, ...body].map((cells) => `| ${cells.join(" | ")} |`);
  const separator = `| ${HEADER.map(() => "---").join(" | ")} |`;
  return [lines[0], separator, ...lines.slice(1)].join("\n");
}

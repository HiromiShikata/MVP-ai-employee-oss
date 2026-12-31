import type { OperatorConsultationReason } from "@/domain/entity/operatorConsultation";

export type PlanReply = {
  ambiguous: boolean;
  readings: string[];
  decisionNeeded: "money" | "contract" | "personalData" | null;
  estimatedMinutes: number;
  workInstructions: string[];
};

export type ReviewReply = {
  passed: boolean;
  findings: { body: string; line: number | null }[];
};

export type SupportAnswer = {
  sentences: { text: string; sourceIds: string[] }[];
  readings: string[];
  consultReason: Extract<
    OperatorConsultationReason,
    "sourceMissing" | "decisionNeeded" | "ambiguousRequest"
  > | null;
};

export const MIN_AMBIGUOUS_READINGS = 2;

function withoutCodeFence(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```[a-zA-Z]*\n([\s\S]*?)\n```$/.exec(trimmed);
  return fenced?.[1] ?? trimmed;
}

function parseJsonObject(text: string, what: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(withoutCodeFence(text));
  } catch {
    throw new Error(`AI の${what}の応答が JSON ではありません`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(
      `AI の${what}の応答の形が不正です: 最上位が JSON のオブジェクトではありません`,
    );
  }
  return parsed as Record<string, unknown>;
}

function stringArrayOf(value: unknown, name: string, what: string): string[] {
  if (!Array.isArray(value)) {
    throw new Error(`AI の${what}の ${name} が配列ではありません`);
  }
  value.forEach((item, index) => {
    if (typeof item !== "string") {
      throw new Error(
        `AI の${what}の ${name}[${index}] が文字列ではありません`,
      );
    }
  });
  return value as string[];
}

function readingsRuleOf(
  ambiguous: boolean,
  readings: string[],
  what: string,
): void {
  if (ambiguous && readings.length < MIN_AMBIGUOUS_READINGS) {
    throw new Error(
      `AI の${what}は ambiguous が true なのに、読み方の候補 readings が ${MIN_AMBIGUOUS_READINGS} つ以上ありません（候補の数: ${readings.length}）`,
    );
  }
  if (!ambiguous && readings.length > 0) {
    throw new Error(
      `AI の${what}は ambiguous が false なのに、readings に候補があります`,
    );
  }
}

export function parsePlanReply(text: string): PlanReply {
  const value = parseJsonObject(text, "計画");
  const decisionNeeded = value.decisionNeeded;
  if (
    decisionNeeded !== null &&
    decisionNeeded !== "money" &&
    decisionNeeded !== "contract" &&
    decisionNeeded !== "personalData"
  ) {
    throw new Error(
      "AI の計画の decisionNeeded は null, money, contract, personalData のどれかです",
    );
  }
  if (typeof value.ambiguous !== "boolean") {
    throw new Error("AI の計画の ambiguous が真偽値ではありません");
  }
  const readings =
    value.readings === undefined
      ? []
      : stringArrayOf(value.readings, "readings", "計画");
  readingsRuleOf(value.ambiguous, readings, "計画");
  if (
    typeof value.estimatedMinutes !== "number" ||
    !Number.isInteger(value.estimatedMinutes) ||
    value.estimatedMinutes <= 0
  ) {
    throw new Error(
      "AI の計画の estimatedMinutes は 1 以上の整数ではありません",
    );
  }
  if (!Array.isArray(value.steps)) {
    throw new Error("AI の計画の steps が配列ではありません");
  }
  const workInstructions: string[] = [];
  value.steps.forEach((step, index) => {
    const item = step as { kind?: unknown; instruction?: unknown };
    if (typeof step !== "object" || step === null || item.kind !== "work") {
      throw new Error(
        `AI の計画の steps[${index}].kind は work だけ許されます`,
      );
    }
    if (typeof item.instruction !== "string") {
      throw new Error(
        `AI の計画の steps[${index}].instruction が文字列ではありません`,
      );
    }
    workInstructions.push(item.instruction);
  });
  if (workInstructions.length === 0) {
    throw new Error("AI の計画に工程がありません");
  }
  return {
    ambiguous: value.ambiguous,
    readings,
    decisionNeeded,
    estimatedMinutes: value.estimatedMinutes,
    workInstructions,
  };
}

export function parseReviewReply(text: string): ReviewReply {
  const value = parseJsonObject(text, "検査");
  if (typeof value.passed !== "boolean") {
    throw new Error("AI の検査の passed が真偽値ではありません");
  }
  if (!Array.isArray(value.findings)) {
    throw new Error("AI の検査の findings が配列ではありません");
  }
  const findings = value.findings.map((finding, index) => {
    const body = (finding as { body?: unknown }).body;
    const line = (finding as { line?: unknown }).line;
    if (typeof body !== "string") {
      throw new Error(
        `AI の検査の findings[${index}].body が文字列ではありません`,
      );
    }
    if (line !== null && typeof line !== "number") {
      throw new Error(
        `AI の検査の findings[${index}].line が数または null ではありません`,
      );
    }
    return { body, line };
  });
  if (!value.passed && findings.length === 0) {
    throw new Error("AI の検査が不合格なのに指摘がありません");
  }
  return { passed: value.passed, findings };
}

const CONSULT_REASONS = [
  "sourceMissing",
  "decisionNeeded",
  "ambiguousRequest",
] as const;

export function parseSupportAnswerReply(text: string): SupportAnswer {
  const value = parseJsonObject(text, "回答");
  if (!Array.isArray(value.sentences)) {
    throw new Error("AI の回答の sentences が配列ではありません");
  }
  const sentences = value.sentences.map((sentence, index) => {
    const item = sentence as { text?: unknown; sourceIds?: unknown };
    if (typeof item.text !== "string") {
      throw new Error(
        `AI の回答の sentences[${index}].text が文字列ではありません`,
      );
    }
    return {
      text: item.text,
      sourceIds: stringArrayOf(
        item.sourceIds,
        `sentences[${index}].sourceIds`,
        "回答",
      ),
    };
  });
  const readings =
    value.readings === undefined
      ? []
      : stringArrayOf(value.readings, "readings", "回答");
  const consultReason = value.consultReason;
  if (
    consultReason !== null &&
    !CONSULT_REASONS.includes(consultReason as (typeof CONSULT_REASONS)[number])
  ) {
    throw new Error(
      "AI の回答の consultReason は null, sourceMissing, decisionNeeded, ambiguousRequest のどれかです",
    );
  }
  if (consultReason === "ambiguousRequest") {
    if (readings.length < MIN_AMBIGUOUS_READINGS) {
      throw new Error(
        `AI の回答は consultReason が ambiguousRequest なのに、読み方の候補 readings が ${MIN_AMBIGUOUS_READINGS} つ以上ありません（候補の数: ${readings.length}）`,
      );
    }
  } else if (readings.length > 0) {
    throw new Error(
      "AI の回答は consultReason が ambiguousRequest でないのに、readings に候補があります",
    );
  }
  return {
    sentences,
    readings,
    consultReason: consultReason as SupportAnswer["consultReason"],
  };
}

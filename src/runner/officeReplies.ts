export type OfficeDeliverableReply = {
  deliverable: string;
  findings: { subject: string; reason: string }[];
};

export type OfficeReviewReply = {
  passed: boolean;
  problems: string[];
};

export const OFFICE_DELIVERABLE_REPLY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["deliverable", "findings"],
  properties: {
    deliverable: { type: "string" },
    findings: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["subject", "reason"],
        properties: {
          subject: { type: "string" },
          reason: { type: "string" },
        },
      },
    },
  },
};

export const OFFICE_REVIEW_REPLY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["passed", "problems"],
  properties: {
    passed: { type: "boolean" },
    problems: { type: "array", items: { type: "string" } },
  },
};

function jsonObjectOf(text: string): unknown {
  const trimmed = text.trim();
  const fenced = /^```[a-zA-Z]*\n([\s\S]*?)\n```$/.exec(trimmed);
  return JSON.parse(fenced?.[1] ?? trimmed);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseOfficeDeliverableReply(
  text: string,
): OfficeDeliverableReply {
  const value = jsonObjectOf(text);
  if (
    !isRecord(value) ||
    typeof value.deliverable !== "string" ||
    value.deliverable.trim() === ""
  ) {
    throw new Error("成果の応答に deliverable がありません");
  }
  if (!Array.isArray(value.findings)) {
    throw new Error("成果の応答に findings がありません");
  }
  const findings = value.findings.map((finding) => {
    if (
      !isRecord(finding) ||
      typeof finding.subject !== "string" ||
      typeof finding.reason !== "string"
    ) {
      throw new Error("findings の形が正しくありません");
    }
    return { subject: finding.subject, reason: finding.reason };
  });
  return {
    deliverable: fullwidthPipeTablesToMarkdown(value.deliverable),
    findings,
  };
}

const FULLWIDTH_PIPE = "｜";

// Converts runs of lines that separate cells with the full-width vertical bar
// (｜) into half-width Markdown tables. A run is two or more consecutive lines
// that contain the bar and have the same number of bars. Other text is kept.
export function fullwidthPipeTablesToMarkdown(text: string): string {
  const lines = text.split("\n");
  const output: string[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    const columns = countOf(line, FULLWIDTH_PIPE);
    if (columns === 0) {
      output.push(line);
      index += 1;
      continue;
    }
    let end = index;
    while (
      end + 1 < lines.length &&
      countOf(lines[end + 1] ?? "", FULLWIDTH_PIPE) === columns
    ) {
      end += 1;
    }
    if (end === index) {
      output.push(line);
      index += 1;
      continue;
    }
    const cellCount = columns + 1;
    for (let row = index; row <= end; row += 1) {
      const cells = (lines[row] ?? "")
        .split(FULLWIDTH_PIPE)
        .map((cell) => cell.trim());
      output.push(`| ${cells.join(" | ")} |`);
      if (row === index) {
        output.push(`| ${Array(cellCount).fill("---").join(" | ")} |`);
      }
    }
    index = end + 1;
  }
  return output.join("\n");
}

function countOf(text: string, character: string): number {
  return text.split(character).length - 1;
}

export function parseOfficeReviewReply(text: string): OfficeReviewReply {
  const value = jsonObjectOf(text);
  if (
    !isRecord(value) ||
    typeof value.passed !== "boolean" ||
    !Array.isArray(value.problems)
  ) {
    throw new Error("検査の応答の形が正しくありません");
  }
  if (!value.problems.every((problem) => typeof problem === "string")) {
    throw new Error("検査の応答の problems の形が正しくありません");
  }
  if (value.passed && value.problems.length > 0) {
    throw new Error("passed が true なのに problems があります");
  }
  return { passed: value.passed, problems: value.problems as string[] };
}

export const OFFICE_FINDINGS_HEADING = "## 人が確かめること";

function singleLineOf(text: string): string {
  return text.replace(/\s*\n\s*/g, " ").trim();
}

export function officeResultDocumentOf(reply: OfficeDeliverableReply): string {
  const findings =
    reply.findings.length === 0
      ? ["- なし"]
      : reply.findings.map(
          (finding) =>
            `- ${singleLineOf(finding.subject)}: ${singleLineOf(finding.reason)}`,
        );
  return [
    reply.deliverable.trim(),
    "",
    OFFICE_FINDINGS_HEADING,
    ...findings,
  ].join("\n");
}

export function parseOfficeResultDocument(body: string): {
  deliverable: string;
  findings: string;
} {
  const marker = `\n${OFFICE_FINDINGS_HEADING}\n`;
  const index = body.lastIndexOf(marker);
  if (index < 0) {
    throw new Error("成果の文に「人が確かめること」の一覧がありません");
  }
  return {
    deliverable: body.slice(0, index).trimEnd(),
    findings: body.slice(index + marker.length),
  };
}

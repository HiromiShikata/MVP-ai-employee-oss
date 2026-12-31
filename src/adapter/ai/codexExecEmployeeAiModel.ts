import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type {
  EmployeeAiModel,
  EmployeeAiReply,
  EmployeeAiRequest,
} from "@/domain/usecase/adapter-interface/employeeAiModel";

import {
  type EmployeeAiPrice,
  type EmployeeAiUsageTokens,
  employeeAiCostYenOf,
} from "./employeeAiPrice";

export type CodexRunner = (
  args: string[],
  stdin: string,
) => Promise<{ exitCode: number; stdout?: string; stderr: string }>;

export type CodexExecEmployeeAiModelConfig = {
  environment: string;
  codexModelId: string;
  run: CodexRunner;
  price?: EmployeeAiPrice | null;
};

export const LOCAL_ENVIRONMENT = "local";

export type CodexUsage = EmployeeAiUsageTokens;

export function codexUsageOf(stdout: string): CodexUsage | null {
  const total: CodexUsage = {
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
  };
  let counted = false;
  for (const line of stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) {
      continue;
    }
    let event: unknown;
    try {
      event = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (
      typeof event !== "object" ||
      event === null ||
      (event as { type?: unknown }).type !== "turn.completed"
    ) {
      continue;
    }
    const usage = (event as { usage?: unknown }).usage;
    if (typeof usage !== "object" || usage === null) {
      continue;
    }
    const {
      input_tokens: input,
      cached_input_tokens: cached,
      output_tokens: output,
    } = usage as {
      input_tokens?: unknown;
      cached_input_tokens?: unknown;
      output_tokens?: unknown;
    };
    if (typeof input === "number" && typeof output === "number") {
      counted = true;
      total.inputTokens += input;
      total.cachedInputTokens += typeof cached === "number" ? cached : 0;
      total.outputTokens += output;
    }
  }
  return counted ? total : null;
}

export function codexCostYenOf(
  usage: CodexUsage,
  price: EmployeeAiPrice | null,
): number {
  return employeeAiCostYenOf(usage, price);
}

export class CodexExecEmployeeAiModel implements EmployeeAiModel {
  public constructor(private readonly config: CodexExecEmployeeAiModelConfig) {}

  public async complete(request: EmployeeAiRequest): Promise<EmployeeAiReply> {
    if (this.config.environment !== LOCAL_ENVIRONMENT) {
      throw new Error(
        "codex exec は ENVIRONMENT が local のときだけ起動できます",
      );
    }
    const directory = mkdtempSync(join(tmpdir(), "codex-last-message-"));
    const outputPath = join(directory, "last-message.txt");
    const schemaPath = join(directory, "reply-schema.json");
    const workingDirectory = request.workingDirectory ?? directory;
    try {
      const schemaArguments: string[] = [];
      if (request.outputSchema !== null) {
        writeFileSync(schemaPath, JSON.stringify(request.outputSchema));
        schemaArguments.push("--output-schema", schemaPath);
      }
      const result = await this.config.run(
        [
          "exec",
          "-m",
          this.config.codexModelId,
          "-c",
          'model_reasoning_effort="medium"',
          "--dangerously-bypass-approvals-and-sandbox",
          "--json",
          ...schemaArguments,
          "-C",
          workingDirectory,
          "--output-last-message",
          outputPath,
          "-",
        ],
        request.prompt,
      );
      if (result.exitCode !== 0) {
        throw new Error(
          `codex exec が ${result.exitCode} で終わりました: ${result.stderr.slice(-2000)}`,
        );
      }
      const usage = codexUsageOf(result.stdout ?? "");
      if (usage === null) {
        throw new Error(
          "codex exec の使用量（turn.completed の usage）を読めませんでした",
        );
      }
      return {
        text: readFileSync(outputPath, "utf8"),
        inputTokens: usage.inputTokens,
        cachedInputTokens: usage.cachedInputTokens,
        outputTokens: usage.outputTokens,
        costYen: codexCostYenOf(usage, this.config.price ?? null),
      };
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }
}

export const spawnCodexExec: CodexRunner = (args, stdin) =>
  new Promise((resolve, reject) => {
    const child = spawn("codex", args, {
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (exitCode) =>
      resolve({ exitCode: exitCode ?? 1, stdout, stderr }),
    );
    child.stdin.end(stdin);
  });

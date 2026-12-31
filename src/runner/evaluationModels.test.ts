import { describe, expect, it } from "vitest";

import type { CodexRunner } from "@/adapter/ai/codexExecEmployeeAiModel";
import type { EmployeeAiPrice } from "@/adapter/ai/employeeAiPrice";

import {
  type EvaluationCallUsage,
  evaluationModelsOf,
} from "./evaluationModels";

const PRICE: EmployeeAiPrice = {
  shortContextLimitTokens: 272000,
  short: { input: 1000000, cachedInput: 0, output: 0 },
  long: { input: 1000000, cachedInput: 0, output: 0 },
};

describe("evaluationModelsOf", () => {
  it("runs the model name it is asked for with codex exec, and records the cache split per call", async () => {
    const runs: string[][] = [];
    const runner: CodexRunner = async (args) => {
      runs.push(args);
      const outputIndex = args.indexOf("--output-last-message");
      const outputPath = args[outputIndex + 1] ?? "";
      const { writeFileSync } = await import("node:fs");
      writeFileSync(outputPath, "ok");
      return {
        exitCode: 0,
        stdout: `${JSON.stringify({
          type: "turn.completed",
          usage: {
            input_tokens: 100,
            cached_input_tokens: 40,
            output_tokens: 7,
          },
        })}\n`,
        stderr: "",
      };
    };
    const usages: EvaluationCallUsage[] = [];
    const models = evaluationModelsOf({
      environment: "local",
      prices: { "gpt-6.1-terra": PRICE },
      run: runner,
      onReply: (usage) => usages.push(usage),
      trace: null,
    });
    await models["gpt-6.1-terra"].complete({
      modelName: "gpt-6.1-terra",
      purpose: "work",
      prompt: "p",
      workingDirectory: null,
      outputSchema: null,
    });
    expect(runs[0]).toContain("gpt-6.1-terra");
    expect(runs[0]).not.toContain("gpt-6-luna");
    expect(usages).toEqual([
      {
        model: "gpt-6.1-terra",
        inputTokens: 100,
        cachedInputTokens: 40,
        outputTokens: 7,
      },
    ]);
  });

  it("refuses the models that are not evaluated", async () => {
    const models = evaluationModelsOf({
      environment: "local",
      prices: {},
      run: async () => ({ exitCode: 0, stdout: "", stderr: "" }),
      onReply: () => undefined,
      trace: null,
    });
    await expect(
      models["claude-sonnet-5.6"].complete({
        modelName: "claude-sonnet-5.6",
        purpose: "work",
        prompt: "p",
        workingDirectory: null,
        outputSchema: null,
      }),
    ).rejects.toThrow("評価は codex exec");
  });
});

import {
  CodexExecEmployeeAiModel,
  type CodexRunner,
} from "@/adapter/ai/codexExecEmployeeAiModel";
import type { EmployeeAiPrice } from "@/adapter/ai/employeeAiPrice";
import type { EmployeeAiModelName } from "@/domain/entity/employeeAiModel";
import type { EmployeeAiModel } from "@/domain/usecase/adapter-interface/employeeAiModel";

export type EvaluationCallUsage = {
  model: EmployeeAiModelName;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
};

export function evaluationModelsOf(input: {
  environment: string;
  prices: Record<string, EmployeeAiPrice>;
  run: CodexRunner;
  onReply: (usage: EvaluationCallUsage) => void;
  trace: ((purpose: string, text: string) => void) | null;
}): Record<EmployeeAiModelName, EmployeeAiModel> {
  const codexFor = (name: "gpt-6-luna" | "gpt-6.1-terra"): EmployeeAiModel => {
    const codexModel = new CodexExecEmployeeAiModel({
      environment: input.environment,
      codexModelId: name,
      run: input.run,
      price: input.prices[name] ?? null,
    });
    return {
      complete: async (request) => {
        const reply = await codexModel.complete(request);
        input.onReply({
          model: name,
          inputTokens: reply.inputTokens,
          cachedInputTokens: reply.cachedInputTokens,
          outputTokens: reply.outputTokens,
        });
        input.trace?.(request.purpose, reply.text);
        return reply;
      },
    };
  };
  const notEvaluated = (name: string): EmployeeAiModel => ({
    complete: async () => {
      throw new Error(
        `評価は codex exec の gpt-6-luna と gpt-6.1-terra だけで行います: ${name}`,
      );
    },
  });
  return {
    "gpt-6-luna": codexFor("gpt-6-luna"),
    "gpt-6.1-terra": codexFor("gpt-6.1-terra"),
    "claude-sonnet-5.6": notEvaluated("claude-sonnet-5.6"),
    scripted: notEvaluated("scripted"),
  };
}

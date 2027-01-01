import { AnthropicEmployeeAiModel } from "../adapter/ai/anthropicEmployeeAiModel";
import { employeeAiPricesFromJson } from "../adapter/ai/employeeAiPriceParser";
import { OpenAiEmployeeAiModel } from "../adapter/ai/openAiEmployeeAiModel";
import type { EmployeeAiModel } from "../domain/usecase/adapter-interface/employeeAiModel";

type EmployeeAiModelEnvironment = {
  EMPLOYEE_AI_PROVIDER?: string;
  OPENAI_API_KEY?: string;
  OPENAI_BASE_URL?: string;
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_BASE_URL?: string;
  EMPLOYEE_AI_PRICES?: string;
};

export function employeeAiModelFromEnvironment(
  env: EmployeeAiModelEnvironment,
): { model: EmployeeAiModel; modelName: "gpt-6-luna" | "claude-sonnet-5.6" } {
  try {
    return buildEmployeeAiModelFromEnvironment(env);
  } catch (error) {
    return {
      model: {
        complete: async () => {
          throw error;
        },
      },
      modelName: "gpt-6-luna",
    };
  }
}

function buildEmployeeAiModelFromEnvironment(env: EmployeeAiModelEnvironment): {
  model: EmployeeAiModel;
  modelName: "gpt-6-luna" | "claude-sonnet-5.6";
} {
  const unavailable = {
    model: {
      complete: async () => {
        throw new Error("AI モデルが設定されていません");
      },
    },
    modelName: "gpt-6-luna" as const,
  };
  if (!env.EMPLOYEE_AI_PROVIDER) {
    return unavailable;
  }
  if (!env.EMPLOYEE_AI_PRICES) return unavailable;
  const prices = employeeAiPricesFromJson(env.EMPLOYEE_AI_PRICES);
  if (env.EMPLOYEE_AI_PROVIDER === "openai") {
    if (!env.OPENAI_API_KEY) return unavailable;
    return {
      model: new OpenAiEmployeeAiModel({
        apiKey: env.OPENAI_API_KEY,
        baseUrl: env.OPENAI_BASE_URL ?? "https://api.openai.com",
        providerModelId: "gpt-6-luna",
        price:
          prices["gpt-6-luna"] ??
          (() => {
            throw new Error(
              "公表価格が EMPLOYEE_AI_PRICES に未設定です: gpt-6-luna",
            );
          })(),
      }),
      modelName: "gpt-6-luna",
    };
  }
  if (env.EMPLOYEE_AI_PROVIDER === "anthropic") {
    if (!env.ANTHROPIC_API_KEY) return unavailable;
    return {
      model: new AnthropicEmployeeAiModel({
        apiKey: env.ANTHROPIC_API_KEY,
        baseUrl: env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com",
        providerModelId: "claude-sonnet-5-6",
        price:
          prices["claude-sonnet-5.6"] ??
          (() => {
            throw new Error(
              "公表価格が EMPLOYEE_AI_PRICES に未設定です: claude-sonnet-5.6",
            );
          })(),
      }),
      modelName: "claude-sonnet-5.6",
    };
  }
  return {
    model: {
      complete: async () => {
        throw new Error("AI モデルが設定されていません");
      },
    },
    modelName: "gpt-6-luna",
  };
}

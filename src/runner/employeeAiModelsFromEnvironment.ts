import { AnthropicEmployeeAiModel } from "@/adapter/ai/anthropicEmployeeAiModel";
import {
  CodexExecEmployeeAiModel,
  LOCAL_ENVIRONMENT,
  spawnCodexExec,
} from "@/adapter/ai/codexExecEmployeeAiModel";
import type { EmployeeAiPrice } from "@/adapter/ai/employeeAiPrice";
import { OpenAiEmployeeAiModel } from "@/adapter/ai/openAiEmployeeAiModel";
import {
  EMPLOYEE_AI_MODEL_NAMES,
  type EmployeeAiModelName,
} from "@/domain/entity/employeeAiModel";
import type { EmployeeAiModel } from "@/domain/usecase/adapter-interface/employeeAiModel";
import { selectEmployeeAiProvider } from "./employeeAiProviderSelection";

function requiredEnv(
  env: Record<string, string | undefined>,
  name: string,
): string {
  const value = env[name];
  if (!value) {
    throw new Error(`環境変数 ${name} が必要です`);
  }
  return value;
}

function unconfiguredModel(name: EmployeeAiModelName): EmployeeAiModel {
  return {
    complete: async () => {
      throw new Error(`AI モデルが設定されていません: ${name}`);
    },
  };
}

function missingPrice(name: string): never {
  throw new Error(`公表価格が RUNNER_PRICES_PATH に未設定です: ${name}`);
}

export function employeeAiModelsFromEnvironment(
  env: Record<string, string | undefined>,
  prices: Record<string, EmployeeAiPrice>,
  scriptedModel: EmployeeAiModel | null = null,
): Record<EmployeeAiModelName, EmployeeAiModel> {
  const models = Object.fromEntries(
    EMPLOYEE_AI_MODEL_NAMES.map((name) => [name, unconfiguredModel(name)]),
  ) as Record<EmployeeAiModelName, EmployeeAiModel>;
  const provider = selectEmployeeAiProvider(env);
  if (provider === "scripted" && scriptedModel) {
    for (const name of EMPLOYEE_AI_MODEL_NAMES) {
      models[name] = scriptedModel;
    }
  }
  if (provider === "codex") {
    for (const name of ["gpt-6-luna", "gpt-6.1-terra"] as const) {
      models[name] = new CodexExecEmployeeAiModel({
        environment: LOCAL_ENVIRONMENT,
        codexModelId: name,
        run: spawnCodexExec,
        price: prices[name] ?? null,
      });
    }
  }
  if (provider === "openai") {
    for (const name of ["gpt-6-luna", "gpt-6.1-terra"] as const) {
      models[name] = new OpenAiEmployeeAiModel({
        apiKey: requiredEnv(env, "OPENAI_API_KEY"),
        baseUrl: env.OPENAI_BASE_URL ?? "https://api.openai.com",
        providerModelId: name,
        price: prices[name] ?? missingPrice(name),
      });
    }
  }
  if (provider === "anthropic") {
    models["claude-sonnet-5.6"] = new AnthropicEmployeeAiModel({
      apiKey: requiredEnv(env, "ANTHROPIC_API_KEY"),
      baseUrl: env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com",
      providerModelId: "claude-sonnet-5-6",
      price: prices["claude-sonnet-5.6"] ?? missingPrice("claude-sonnet-5.6"),
    });
  }
  return models;
}

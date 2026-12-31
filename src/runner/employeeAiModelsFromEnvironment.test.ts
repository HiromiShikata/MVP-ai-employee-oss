import { afterEach, describe, expect, it, vi } from "vitest";

import { AnthropicEmployeeAiModel } from "@/adapter/ai/anthropicEmployeeAiModel";
import { CodexExecEmployeeAiModel } from "@/adapter/ai/codexExecEmployeeAiModel";
import type { EmployeeAiPrice } from "@/adapter/ai/employeeAiPrice";
import { OpenAiEmployeeAiModel } from "@/adapter/ai/openAiEmployeeAiModel";
import type { EmployeeAiModelName } from "@/domain/entity/employeeAiModel";
import type {
  EmployeeAiModel,
  EmployeeAiRequest,
} from "@/domain/usecase/adapter-interface/employeeAiModel";
import { employeeAiModelsFromEnvironment } from "./employeeAiModelsFromEnvironment";

type ModelKind = "openai" | "anthropic" | "codex" | "unconfigured";

const price: EmployeeAiPrice = {
  shortContextLimitTokens: 1000,
  short: { input: 1, cachedInput: 1, output: 1 },
  long: { input: 1, cachedInput: 1, output: 1 },
};

const allUnconfigured: Record<EmployeeAiModelName, ModelKind> = {
  "gpt-6-luna": "unconfigured",
  "gpt-6.1-terra": "unconfigured",
  "claude-sonnet-5.6": "unconfigured",
  scripted: "unconfigured",
};

const openAiKey = { EMPLOYEE_AI_PROVIDER: "openai", OPENAI_API_KEY: "key" };
const anthropicKey = {
  EMPLOYEE_AI_PROVIDER: "anthropic",
  ANTHROPIC_API_KEY: "key",
};

type Case =
  | {
      title: string;
      env: Record<string, string | undefined>;
      prices: Record<string, EmployeeAiPrice>;
      kinds: Record<EmployeeAiModelName, ModelKind>;
      endpoint?: { model: EmployeeAiModelName; url: string };
    }
  | {
      title: string;
      env: Record<string, string | undefined>;
      prices: Record<string, EmployeeAiPrice>;
      throws: string;
    };

const cases: Case[] = [
  {
    title: "openai with a key and prices for both GPT models",
    env: openAiKey,
    prices: { "gpt-6-luna": price, "gpt-6.1-terra": price },
    kinds: {
      ...allUnconfigured,
      "gpt-6-luna": "openai",
      "gpt-6.1-terra": "openai",
    },
    endpoint: {
      model: "gpt-6-luna",
      url: "https://api.openai.com/v1/responses",
    },
  },
  {
    title: "openai with OPENAI_BASE_URL overriding the default",
    env: { ...openAiKey, OPENAI_BASE_URL: "http://127.0.0.1:9" },
    prices: { "gpt-6-luna": price, "gpt-6.1-terra": price },
    kinds: {
      ...allUnconfigured,
      "gpt-6-luna": "openai",
      "gpt-6.1-terra": "openai",
    },
    endpoint: {
      model: "gpt-6.1-terra",
      url: "http://127.0.0.1:9/v1/responses",
    },
  },
  {
    title: "anthropic with a key and a price for claude-sonnet-5.6",
    env: anthropicKey,
    prices: { "claude-sonnet-5.6": price },
    kinds: { ...allUnconfigured, "claude-sonnet-5.6": "anthropic" },
    endpoint: {
      model: "claude-sonnet-5.6",
      url: "https://api.anthropic.com/v1/messages",
    },
  },
  {
    title: "anthropic with ANTHROPIC_BASE_URL overriding the default",
    env: { ...anthropicKey, ANTHROPIC_BASE_URL: "http://127.0.0.1:9" },
    prices: { "claude-sonnet-5.6": price },
    kinds: { ...allUnconfigured, "claude-sonnet-5.6": "anthropic" },
    endpoint: {
      model: "claude-sonnet-5.6",
      url: "http://127.0.0.1:9/v1/messages",
    },
  },
  {
    title: "codex provider with ENVIRONMENT local builds codex exec models",
    env: { EMPLOYEE_AI_PROVIDER: "codex", ENVIRONMENT: "local" },
    prices: { "gpt-6-luna": price, "gpt-6.1-terra": price },
    kinds: {
      ...allUnconfigured,
      "gpt-6-luna": "codex",
      "gpt-6.1-terra": "codex",
    },
  },
  {
    title: "codex provider outside ENVIRONMENT local refuses every model",
    env: { EMPLOYEE_AI_PROVIDER: "codex", ENVIRONMENT: "staging" },
    prices: { "gpt-6-luna": price, "gpt-6.1-terra": price },
    kinds: allUnconfigured,
  },
  {
    title: "openai provider without OPENAI_API_KEY refuses every model",
    env: { EMPLOYEE_AI_PROVIDER: "openai" },
    prices: { "gpt-6-luna": price, "gpt-6.1-terra": price },
    kinds: allUnconfigured,
  },
  {
    title: "no provider selected refuses every model",
    env: {},
    prices: {},
    kinds: allUnconfigured,
  },
  {
    title: "openai with a key but no price for gpt-6.1-terra throws naming it",
    env: openAiKey,
    prices: { "gpt-6-luna": price },
    kinds: allUnconfigured,
    throws: "gpt-6.1-terra",
  },
  {
    title: "openai with a key and no prices at all throws naming gpt-6-luna",
    env: openAiKey,
    prices: {},
    kinds: allUnconfigured,
    throws: "gpt-6-luna",
  },
  {
    title:
      "anthropic with a key but no price for claude-sonnet-5.6 throws naming it",
    env: anthropicKey,
    prices: {},
    kinds: allUnconfigured,
    throws: "claude-sonnet-5.6",
  },
];

function requestFor(modelName: EmployeeAiModelName): EmployeeAiRequest {
  return {
    modelName,
    purpose: "work",
    prompt: "pin the model build",
    workingDirectory: null,
    outputSchema: null,
  };
}

function kindOf(model: EmployeeAiModel): ModelKind {
  if (model instanceof OpenAiEmployeeAiModel) {
    return "openai";
  }
  if (model instanceof AnthropicEmployeeAiModel) {
    return "anthropic";
  }
  if (model instanceof CodexExecEmployeeAiModel) {
    return "codex";
  }
  return "unconfigured";
}

async function requestedUrlOf(
  model: EmployeeAiModel,
  modelName: EmployeeAiModelName,
) {
  const fetchSpy = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValue(new Error("fetch intercepted by test"));
  try {
    await model.complete(requestFor(modelName)).catch(() => undefined);
    return String(fetchSpy.mock.calls[0]?.[0]);
  } finally {
    fetchSpy.mockRestore();
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("employeeAiModelsFromEnvironment", () => {
  it("builds the model kind, refusing model, missing-price error and base URL for each provider case", async () => {
    for (const testCase of cases) {
      if ("throws" in testCase) {
        expect(
          () => employeeAiModelsFromEnvironment(testCase.env, testCase.prices),
          testCase.title,
        ).toThrow(testCase.throws);
        continue;
      }
      const models = employeeAiModelsFromEnvironment(
        testCase.env,
        testCase.prices,
      );
      const kinds = Object.fromEntries(
        Object.entries(models).map(([name, model]) => [name, kindOf(model)]),
      );
      expect(kinds, testCase.title).toEqual(testCase.kinds);
      for (const [name, kind] of Object.entries(testCase.kinds)) {
        if (kind !== "unconfigured") {
          continue;
        }
        await expect(
          models[name as EmployeeAiModelName].complete(
            requestFor(name as EmployeeAiModelName),
          ),
          testCase.title,
        ).rejects.toThrow(`AI モデルが設定されていません: ${name}`);
      }
      if (testCase.endpoint) {
        expect(
          await requestedUrlOf(
            models[testCase.endpoint.model],
            testCase.endpoint.model,
          ),
          testCase.title,
        ).toBe(testCase.endpoint.url);
      }
    }
  });
});

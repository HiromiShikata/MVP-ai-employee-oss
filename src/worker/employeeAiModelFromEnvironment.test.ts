import { describe, expect, it } from "vitest";
import { employeeAiModelFromEnvironment } from "@/worker/employeeAiModelFromEnvironment";
import { type Env, handleRequest } from "@/worker/index";

const validPrices = JSON.stringify({
  models: {
    "gpt-6-luna": {
      shortContextLimitTokens: 1000,
      short: { input: 1, cachedInput: 0.1, output: 2 },
      long: { input: 1, cachedInput: 0.1, output: 2 },
    },
  },
});

function fakeEnv(overrides: Partial<Env> = {}): Env {
  return {
    ASSETS: {
      fetch: async () => new Response("asset", { status: 200 }),
    } as unknown as Fetcher,
    DB: {} as D1Database,
    FILES: {} as R2Bucket,
    ...overrides,
  };
}

describe("employeeAiModelFromEnvironment", () => {
  it.each([
    {
      name: "malformed EMPLOYEE_AI_PRICES JSON",
      prices: "{not json",
      expectedError: SyntaxError,
      expectedMessage: undefined,
    },
    {
      name: "EMPLOYEE_AI_PRICES without the gpt-6-luna price",
      prices: JSON.stringify({ models: {} }),
      expectedError: Error,
      expectedMessage: "公表価格が EMPLOYEE_AI_PRICES に未設定です: gpt-6-luna",
    },
  ])(
    "does not throw while building the model for $name, and its complete rejects with the configuration error",
    async ({ prices, expectedError, expectedMessage }) => {
      let built: ReturnType<typeof employeeAiModelFromEnvironment> | undefined;
      expect(() => {
        built = employeeAiModelFromEnvironment({
          EMPLOYEE_AI_PROVIDER: "openai",
          OPENAI_API_KEY: "test-key",
          EMPLOYEE_AI_PRICES: prices,
        });
      }).not.toThrow();
      if (!built) throw new Error("model was not built");
      const rejection = built.model.complete({} as never);
      await expect(rejection).rejects.toThrow(expectedError);
      if (expectedMessage !== undefined) {
        await expect(rejection).rejects.toThrow(expectedMessage);
      }
    },
  );

  it.each([
    {
      name: "valid OpenAI configuration",
      env: {
        EMPLOYEE_AI_PROVIDER: "openai",
        OPENAI_API_KEY: "test-key",
        EMPLOYEE_AI_PRICES: validPrices,
      },
      expectedModelName: "gpt-6-luna",
    },
  ])("builds the model for $name", ({ env, expectedModelName }) => {
    const built = employeeAiModelFromEnvironment(env);
    expect(built.modelName).toBe(expectedModelName);
  });
});

describe("handleRequest with the chat flag OFF", () => {
  it.each([
    {
      name: "malformed EMPLOYEE_AI_PRICES",
      overrides: {
        EMPLOYEE_AI_PROVIDER: "openai",
        OPENAI_API_KEY: "test-key",
        EMPLOYEE_AI_PRICES: "{not json",
      },
    },
    {
      name: "EMPLOYEE_AI_PRICES without gpt-6-luna",
      overrides: {
        EMPLOYEE_AI_PROVIDER: "openai",
        OPENAI_API_KEY: "test-key",
        EMPLOYEE_AI_PRICES: JSON.stringify({ models: {} }),
      },
    },
  ])(
    "answers a non-chat /api route with 200 when $name is set",
    async ({ overrides }) => {
      const response = await handleRequest(
        new Request("https://example.test/api/health"),
        fakeEnv({ ...overrides, CHAT_ENABLED: undefined }),
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ status: "ok" });
    },
  );
});

import { describe, expect, it } from "vitest";

import { selectEmployeeAiProvider } from "./employeeAiProviderSelection";

type Environment = {
  ENVIRONMENT?: string;
  EMPLOYEE_AI_PROVIDER?: string;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
};

describe("selectEmployeeAiProvider", () => {
  it("selects a paid provider only on an explicit EMPLOYEE_AI_PROVIDER with its key, and codex only on ENVIRONMENT=local", () => {
    const cases: {
      name: string;
      env: Environment;
      expected: "openai" | "anthropic" | "codex" | "scripted" | "none";
    }[] = [
      {
        name: "everything unset selects none",
        env: {},
        expected: "none",
      },
      {
        name: "keys set without EMPLOYEE_AI_PROVIDER select none",
        env: { OPENAI_API_KEY: "sk-test", ANTHROPIC_API_KEY: "ak-test" },
        expected: "none",
      },
      {
        name: "ENVIRONMENT unset with keys set and no provider selects none",
        env: { OPENAI_API_KEY: "sk-test" },
        expected: "none",
      },
      {
        name: "scripted selects scripted only on ENVIRONMENT=local",
        env: { ENVIRONMENT: "local", EMPLOYEE_AI_PROVIDER: "scripted" },
        expected: "scripted",
      },
      {
        name: "scripted outside local selects none",
        env: { EMPLOYEE_AI_PROVIDER: "scripted" },
        expected: "none",
      },
      {
        name: "openai with its key selects openai",
        env: { EMPLOYEE_AI_PROVIDER: "openai", OPENAI_API_KEY: "sk-test" },
        expected: "openai",
      },
      {
        name: "openai without its key selects none",
        env: { EMPLOYEE_AI_PROVIDER: "openai", ANTHROPIC_API_KEY: "ak-test" },
        expected: "none",
      },
      {
        name: "anthropic with its key selects anthropic",
        env: {
          EMPLOYEE_AI_PROVIDER: "anthropic",
          ANTHROPIC_API_KEY: "ak-test",
        },
        expected: "anthropic",
      },
      {
        name: "anthropic without its key selects none",
        env: { EMPLOYEE_AI_PROVIDER: "anthropic", OPENAI_API_KEY: "sk-test" },
        expected: "none",
      },
      {
        name: "codex with ENVIRONMENT=local selects codex",
        env: { ENVIRONMENT: "local", EMPLOYEE_AI_PROVIDER: "codex" },
        expected: "codex",
      },
      {
        name: "codex without ENVIRONMENT=local selects none",
        env: { EMPLOYEE_AI_PROVIDER: "codex" },
        expected: "none",
      },
      {
        name: "codex with ENVIRONMENT other than local selects none",
        env: { ENVIRONMENT: "production", EMPLOYEE_AI_PROVIDER: "codex" },
        expected: "none",
      },
      {
        name: "unknown provider value selects none even with keys set",
        env: {
          ENVIRONMENT: "local",
          EMPLOYEE_AI_PROVIDER: "gemini",
          OPENAI_API_KEY: "sk-test",
          ANTHROPIC_API_KEY: "ak-test",
        },
        expected: "none",
      },
      {
        name: "provider value with different case selects none",
        env: { EMPLOYEE_AI_PROVIDER: "OpenAI", OPENAI_API_KEY: "sk-test" },
        expected: "none",
      },
    ];

    for (const testCase of cases) {
      expect(selectEmployeeAiProvider(testCase.env), testCase.name).toBe(
        testCase.expected,
      );
    }
  });
});

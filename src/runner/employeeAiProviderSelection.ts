export type EmployeeAiProvider =
  "openai" | "anthropic" | "codex" | "scripted" | "none";

export function selectEmployeeAiProvider(env: {
  ENVIRONMENT?: string;
  EMPLOYEE_AI_PROVIDER?: string;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
}): EmployeeAiProvider {
  switch (env.EMPLOYEE_AI_PROVIDER) {
    case "openai":
      return env.OPENAI_API_KEY ? "openai" : "none";
    case "anthropic":
      return env.ANTHROPIC_API_KEY ? "anthropic" : "none";
    case "codex":
      return env.ENVIRONMENT === "local" ? "codex" : "none";
    case "scripted":
      return env.ENVIRONMENT === "local" ? "scripted" : "none";
    default:
      return "none";
  }
}

export const EMPLOYEE_AI_MODEL_NAMES = [
  "gpt-6-luna",
  "gpt-6.1-terra",
  "claude-sonnet-5.6",
  "scripted",
] as const;

export type EmployeeAiModelName = (typeof EMPLOYEE_AI_MODEL_NAMES)[number];

export const OPERATOR_SELECTABLE_AI_MODEL_NAMES = [
  "gpt-6-luna",
  "gpt-6.1-terra",
  "claude-sonnet-5.6",
] as const;

export type OperatorSelectableAiModelName =
  (typeof OPERATOR_SELECTABLE_AI_MODEL_NAMES)[number];

export const EMPLOYEE_AI_PURPOSES = ["plan", "work", "review"] as const;

export type EmployeeAiPurpose = (typeof EMPLOYEE_AI_PURPOSES)[number];

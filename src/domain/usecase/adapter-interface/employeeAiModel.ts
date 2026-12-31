import type {
  EmployeeAiModelName,
  EmployeeAiPurpose,
} from "../../entity/employeeAiModel";

export type EmployeeAiJsonSchema = Record<string, unknown>;

export type EmployeeAiRequest = {
  modelName: EmployeeAiModelName;
  purpose: EmployeeAiPurpose;
  prompt: string;
  workingDirectory: string | null;
  outputSchema: EmployeeAiJsonSchema | null;
};

export type EmployeeAiReply = {
  text: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  costYen: number;
};

export interface EmployeeAiModel {
  complete(request: EmployeeAiRequest): Promise<EmployeeAiReply>;
}

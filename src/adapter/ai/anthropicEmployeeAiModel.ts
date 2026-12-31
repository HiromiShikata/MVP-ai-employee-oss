import type {
  EmployeeAiModel,
  EmployeeAiReply,
  EmployeeAiRequest,
} from "@/domain/usecase/adapter-interface/employeeAiModel";

import { type EmployeeAiPrice, employeeAiCostYenOf } from "./employeeAiPrice";

export type AnthropicEmployeeAiModelConfig = {
  apiKey: string;
  baseUrl: string;
  providerModelId: string;
  price: EmployeeAiPrice;
};

type MessagesBody = {
  content: { type: string; text?: string; input?: unknown }[];
  usage: {
    input_tokens: number;
    cache_read_input_tokens?: number;
    output_tokens: number;
  };
};

export const ANTHROPIC_API_VERSION = "2023-06-01";
export const ANTHROPIC_MAX_OUTPUT_TOKENS = 4096;
export const ANTHROPIC_REPLY_TOOL_NAME = "employee_reply";

export class AnthropicEmployeeAiModel implements EmployeeAiModel {
  public constructor(private readonly config: AnthropicEmployeeAiModelConfig) {}

  public async complete(request: EmployeeAiRequest): Promise<EmployeeAiReply> {
    const structured =
      request.outputSchema === null
        ? {}
        : {
            tools: [
              {
                name: ANTHROPIC_REPLY_TOOL_NAME,
                description: "仕事の応答を、この形で返します。",
                input_schema: request.outputSchema,
              },
            ],
            tool_choice: { type: "tool", name: ANTHROPIC_REPLY_TOOL_NAME },
          };
    const response = await fetch(`${this.config.baseUrl}/v1/messages`, {
      method: "POST",
      headers: {
        "x-api-key": this.config.apiKey,
        "anthropic-version": ANTHROPIC_API_VERSION,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: this.config.providerModelId,
        max_tokens: ANTHROPIC_MAX_OUTPUT_TOKENS,
        messages: [{ role: "user", content: request.prompt }],
        ...structured,
      }),
    });
    if (!response.ok) {
      throw new Error(`Anthropic API が ${response.status} を返しました`);
    }
    const body = (await response.json()) as MessagesBody;
    const text =
      request.outputSchema === null
        ? body.content
            .filter((part) => part.type === "text")
            .map((part) => part.text ?? "")
            .join("")
        : JSON.stringify(
            body.content.find((part) => part.type === "tool_use")?.input ?? {},
          );
    const usage = {
      inputTokens: body.usage.input_tokens,
      cachedInputTokens: body.usage.cache_read_input_tokens ?? 0,
      outputTokens: body.usage.output_tokens,
    };
    return {
      text,
      ...usage,
      costYen: employeeAiCostYenOf(usage, this.config.price),
    };
  }
}

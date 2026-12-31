import type {
  EmployeeAiModel,
  EmployeeAiReply,
  EmployeeAiRequest,
} from "@/domain/usecase/adapter-interface/employeeAiModel";

import { type EmployeeAiPrice, employeeAiCostYenOf } from "./employeeAiPrice";

export type OpenAiEmployeeAiModelConfig = {
  apiKey: string;
  baseUrl: string;
  providerModelId: string;
  price: EmployeeAiPrice;
};

type ResponsesBody = {
  output: { type: string; content?: { type: string; text?: string }[] }[];
  usage: {
    input_tokens: number;
    input_tokens_details?: { cached_tokens?: number };
    output_tokens: number;
  };
};

export const OPENAI_REPLY_SCHEMA_NAME = "employee_reply";

export class OpenAiEmployeeAiModel implements EmployeeAiModel {
  public constructor(private readonly config: OpenAiEmployeeAiModelConfig) {}

  public async complete(request: EmployeeAiRequest): Promise<EmployeeAiReply> {
    const response = await fetch(`${this.config.baseUrl}/v1/responses`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.config.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: this.config.providerModelId,
        input: request.prompt,
        ...(request.outputSchema === null
          ? {}
          : {
              text: {
                format: {
                  type: "json_schema",
                  name: OPENAI_REPLY_SCHEMA_NAME,
                  schema: request.outputSchema,
                  strict: true,
                },
              },
            }),
      }),
    });
    if (!response.ok) {
      throw new Error(`OpenAI API が ${response.status} を返しました`);
    }
    const body = (await response.json()) as ResponsesBody;
    const text = body.output
      .filter((item) => item.type === "message")
      .flatMap((item) => item.content ?? [])
      .filter((part) => part.type === "output_text")
      .map((part) => part.text ?? "")
      .join("");
    const usage = {
      inputTokens: body.usage.input_tokens,
      cachedInputTokens: body.usage.input_tokens_details?.cached_tokens ?? 0,
      outputTokens: body.usage.output_tokens,
    };
    return {
      text,
      ...usage,
      costYen: employeeAiCostYenOf(usage, this.config.price),
    };
  }
}

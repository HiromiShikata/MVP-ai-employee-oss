import { DomainError } from "../../domain/entity/domainError";
import type { EmployeeAiModelName } from "../../domain/entity/employeeAiModel";
import { TASK_TITLE_MAX_LENGTH } from "../../domain/entity/task";
import type { EmployeeAiModel } from "../../domain/usecase/adapter-interface/employeeAiModel";
import type {
  EmployeeChatReplyInput,
  EmployeeChatReplyWriter,
} from "../../domain/usecase/adapter-interface/employeeChatReplyWriter";
export class AiModelEmployeeChatReplyWriter implements EmployeeChatReplyWriter {
  constructor(
    private readonly model: EmployeeAiModel,
    private readonly modelName: EmployeeAiModelName,
  ) {}
  async respond(input: EmployeeChatReplyInput) {
    const result = await this.model.complete({
      modelName: this.modelName,
      purpose: "work",
      prompt: `JSONで返してください。kind は task または question、task の title と body、question の reply を使い、使わない文字列フィールドは空文字にしてください。依頼:\n${input.messageBody}\n最近の会話:\n${input.recentBodies.join("\n")}`,
      workingDirectory: null,
      outputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          kind: { type: "string", enum: ["task", "question"] },
          title: { type: "string" },
          body: { type: "string" },
          reply: { type: "string" },
        },
        required: ["kind", "title", "body", "reply"],
      },
    });
    try {
      const parsed = JSON.parse(result.text) as Record<string, unknown>;
      if (
        parsed.kind === "task" &&
        typeof parsed.title === "string" &&
        typeof parsed.body === "string"
      )
        return {
          kind: "task" as const,
          title: parsed.title.slice(0, TASK_TITLE_MAX_LENGTH),
          body: parsed.body,
        };
      if (parsed.kind === "question" && typeof parsed.reply === "string")
        return { kind: "question" as const, reply: parsed.reply };
    } catch {}
    throw new DomainError("unavailable", "AI社員の返答を解釈できません");
  }
}

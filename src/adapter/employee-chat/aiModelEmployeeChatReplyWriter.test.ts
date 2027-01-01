import { describe, expect, it } from "vitest";
import { TASK_TITLE_MAX_LENGTH } from "../../domain/entity/task";
import type { EmployeeAiModel } from "../../domain/usecase/adapter-interface/employeeAiModel";
import { AiModelEmployeeChatReplyWriter } from "./aiModelEmployeeChatReplyWriter";

function modelReturning(
  text: string,
): EmployeeAiModel & { requests: unknown[] } {
  const requests: unknown[] = [];
  return {
    requests,
    async complete(request) {
      requests.push(request);
      return {
        text,
        inputTokens: 1,
        cachedInputTokens: 0,
        outputTokens: 1,
        costYen: 1,
      };
    },
  };
}

describe("AiModelEmployeeChatReplyWriter", () => {
  it("sends a work request containing the message and recent bodies and parses a task", async () => {
    const model = modelReturning(
      '{"kind":"task","title":"資料作成","body":"作る"}',
    );
    const writer = new AiModelEmployeeChatReplyWriter(model, "scripted");
    await expect(
      writer.respond({
        tenantId: "tenant-1",
        employeeId: "employee-1",
        organizationId: "organization-1",
        messageBody: "この資料を作って",
        recentBodies: ["前の会話"],
      }),
    ).resolves.toEqual({ kind: "task", title: "資料作成", body: "作る" });
    expect(model.requests[0]).toMatchObject({
      modelName: "scripted",
      purpose: "work",
      workingDirectory: null,
      outputSchema: expect.any(Object),
      prompt: expect.stringContaining("この資料を作って"),
    });
    expect(model.requests[0]?.outputSchema).toEqual({
      type: "object",
      additionalProperties: false,
      properties: {
        kind: { type: "string", enum: ["task", "question"] },
        title: { type: "string" },
        body: { type: "string" },
        reply: { type: "string" },
      },
      required: ["kind", "title", "body", "reply"],
    });
    expect(model.requests[0]?.prompt).toContain("kind");
    expect(model.requests[0]?.prompt).toContain("title");
    expect(model.requests[0]?.prompt).toContain("body");
    expect(model.requests[0]?.prompt).toContain("reply");
    expect(model.requests[0]).toMatchObject({
      prompt: expect.stringContaining("前の会話"),
    });
  });

  it("cuts long titles and rejects unsupported reply kinds", async () => {
    const title = "あ".repeat(TASK_TITLE_MAX_LENGTH + 3);
    const writer = new AiModelEmployeeChatReplyWriter(
      modelReturning(JSON.stringify({ kind: "task", title, body: "内容" })),
      "scripted",
    );
    await expect(
      writer.respond({
        tenantId: "tenant-1",
        employeeId: "employee-1",
        organizationId: "organization-1",
        messageBody: "依頼",
        recentBodies: [],
      }),
    ).resolves.toMatchObject({
      kind: "task",
      title: title.slice(0, TASK_TITLE_MAX_LENGTH),
    });
    const invalid = new AiModelEmployeeChatReplyWriter(
      modelReturning('{"kind":"other"}'),
      "scripted",
    );
    await expect(
      invalid.respond({
        tenantId: "tenant-1",
        employeeId: "employee-1",
        organizationId: "organization-1",
        messageBody: "依頼",
        recentBodies: [],
      }),
    ).rejects.toMatchObject({ kind: "unavailable" });
  });
});

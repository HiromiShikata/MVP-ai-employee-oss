import { describe, expect, it } from "vitest";
import type { OperatorConsultationMessage } from "../entity/operatorConsultation";
import type {
  EmployeeAiReply,
  EmployeeAiRequest,
} from "./adapter-interface/employeeAiModel";
import type { OperatorConsultationReplyRepository } from "./adapter-interface/repository/operatorConsultationReplyRepository";
import { answerPendingOperatorConsultations } from "./operatorConsultationReplyUseCase";

type MemoryModel = {
  requests: EmployeeAiRequest[];
  complete(request: EmployeeAiRequest): Promise<EmployeeAiReply>;
};

type MemoryRepository = OperatorConsultationReplyRepository & {
  insertedMessages: OperatorConsultationMessage[];
  releasedTokens: string[];
};

function memoryRepository(): MemoryRepository {
  const insertedMessages: OperatorConsultationMessage[] = [];
  const releasedTokens: string[] = [];
  const consultation = {
    id: "consultation-1",
    tenantId: "tenant-1",
    latestMessage: {
      id: "question-1",
      tenantId: "tenant-1",
      operatorConsultationId: "consultation-1",
      author: "operator" as const,
      body: "何を返しますか？",
      createdAt: "2026-12-31T00:00:00.000Z",
    },
  };
  return {
    insertedMessages,
    releasedTokens,
    async listPendingOperatorReplies() {
      return [consultation];
    },
    async claimOperatorReply() {
      return true;
    },
    async insertEmployeeReply(_consultationId, message) {
      insertedMessages.push(message);
      return true;
    },
    async releaseOperatorReply(_consultationId, token) {
      releasedTokens.push(token);
    },
  };
}

function memoryModel(): MemoryModel {
  const requests: EmployeeAiRequest[] = [];
  return {
    requests,
    async complete(request) {
      requests.push(request);
      expect(request.outputSchema).toEqual({
        type: "object",
        additionalProperties: false,
        properties: { reply: { type: "string" } },
        required: ["reply"],
      });
      return {
        text: JSON.stringify({ reply: "相談への返答本文" }),
        inputTokens: 1,
        cachedInputTokens: 0,
        outputTokens: 1,
        costYen: 0,
      };
    },
  };
}

describe("answerPendingOperatorConsultations", () => {
  it("passes a strict reply schema and stores the reply string from the model JSON", async () => {
    const repository = memoryRepository();
    const model = memoryModel();
    let nextId = 0;

    await answerPendingOperatorConsultations({
      repository,
      model,
      modelName: "scripted",
      now: () => new Date("2026-12-31T01:00:00.000Z"),
      newId: () => `generated-${++nextId}`,
    });

    expect(model.requests).toHaveLength(1);
    expect(repository.insertedMessages).toEqual([
      {
        id: "generated-2",
        tenantId: "tenant-1",
        operatorConsultationId: "consultation-1",
        author: "employee",
        body: "相談への返答本文",
        createdAt: "2026-12-31T01:00:00.000Z",
      },
    ]);
    expect(repository.releasedTokens).toEqual([]);
  });
});

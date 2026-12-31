import { describe, expect, it, vi } from "vitest";

import type { Actor } from "@/domain/entity/actor";
import type { Dependencies } from "@/domain/usecase/dependencies";
import {
  operatorConsultationAnswer,
  operatorConsultationFind,
  operatorConsultationList,
  operatorConsultationMessageCreate,
} from "@/domain/usecase/operatorConsultationUseCase";

const superAdmin: Actor = {
  id: "operator",
  name: "高橋健一",
  email: "operator@example.test",
  tenantId: null,
  tenantName: null,
  isSuperAdmin: true,
  isOwner: false,
  permissions: [],
};
const owner: Actor = {
  ...superAdmin,
  id: "owner",
  tenantId: "tenant",
  tenantName: "星川工房株式会社",
  isSuperAdmin: false,
  isOwner: true,
};

function memoryDependencies() {
  const detail = {
    id: "consultation-1",
    tenantName: "星川工房株式会社",
    occupationName: "経理",
    taskTitle: "請求書を確認",
    reason: "decisionNeeded" as const,
    createdAt: "2026-12-30T00:00:00.000Z",
    status: "open" as const,
    messages: [
      {
        id: "message-1",
        author: "employee" as const,
        body: "判断が必要です",
        createdAt: "2026-12-30T00:01:00.000Z",
      },
    ],
  };
  const messages: { id: string; body: string; createdAt: string }[] = [];
  const execute = vi.fn(async () => undefined);
  const dependencies = {
    operatorConsultations: {
      listWaiting: async () => [detail],
      findDetail: async (id: string) => (id === detail.id ? detail : null),
      appendOperatorMessage: async (
        _id: string,
        message: { id: string; body: string; createdAt: string },
      ) => messages.push(message),
    },
    operatorConsultationAnswers: { execute },
  } as unknown as Dependencies;
  return { dependencies, detail, messages, execute };
}

describe("operator consultation use cases", () => {
  it("lists only waiting consultations and finds a detail", async () => {
    const memory = memoryDependencies();
    await expect(
      operatorConsultationList(memory.dependencies, superAdmin),
    ).resolves.toEqual([memory.detail]);
    await expect(
      operatorConsultationFind(
        memory.dependencies,
        superAdmin,
        "consultation-1",
      ),
    ).resolves.toEqual(memory.detail);
    await expect(
      operatorConsultationFind(memory.dependencies, superAdmin, "missing"),
    ).rejects.toMatchObject({ kind: "not_found" });
  });

  it("requires SuperAdmin for every operation", async () => {
    const memory = memoryDependencies();
    await expect(
      operatorConsultationList(memory.dependencies, owner),
    ).rejects.toMatchObject({ kind: "forbidden" });
    await expect(
      operatorConsultationFind(memory.dependencies, owner, "consultation-1"),
    ).rejects.toMatchObject({ kind: "forbidden" });
    await expect(
      operatorConsultationMessageCreate(
        memory.dependencies,
        owner,
        "consultation-1",
        "返事",
      ),
    ).rejects.toMatchObject({ kind: "forbidden" });
    await expect(
      operatorConsultationAnswer(memory.dependencies, owner, "consultation-1", {
        body: "進めます",
        decision: "proceed",
        customerQuestion: null,
      }),
    ).rejects.toMatchObject({ kind: "forbidden" });
  });

  it.each([
    { decision: "proceed", body: "", customerQuestion: null },
    {
      decision: "proceed",
      body: "進めます",
      customerQuestion: {
        body: "質問",
        options: [
          { label: "はい", consequence: "進む" },
          { label: "いいえ", consequence: "止まる" },
        ],
      },
    },
    { decision: "ask_customer", body: "返事", customerQuestion: null },
    {
      decision: "ask_customer",
      body: "返事",
      customerQuestion: {
        body: "",
        options: [
          { label: "はい", consequence: "進む" },
          { label: "いいえ", consequence: "止まる" },
        ],
      },
    },
    {
      decision: "ask_customer",
      body: "返事",
      customerQuestion: {
        body: "質問",
        options: [{ label: "はい", consequence: "進む" }],
      },
    },
    {
      decision: "ask_customer",
      body: "返事",
      customerQuestion: {
        body: "質問",
        options: [
          { label: "", consequence: "進む" },
          { label: "いいえ", consequence: "止まる" },
        ],
      },
    },
  ] as const)("rejects invalid answer input", async (input) => {
    const memory = memoryDependencies();
    await expect(
      operatorConsultationAnswer(
        memory.dependencies,
        superAdmin,
        "consultation-1",
        input,
      ),
    ).rejects.toMatchObject({ kind: "invalid" });
    expect(memory.execute).not.toHaveBeenCalled();
  });

  it("appends a non-empty operator message and rejects answered consultations", async () => {
    const memory = memoryDependencies();
    await expect(
      operatorConsultationMessageCreate(
        memory.dependencies,
        superAdmin,
        "consultation-1",
        "  返事  ",
      ),
    ).resolves.toBeUndefined();
    expect(memory.messages[0]?.body).toBe("返事");
    await expect(
      operatorConsultationMessageCreate(
        memory.dependencies,
        superAdmin,
        "missing",
        "返事",
      ),
    ).rejects.toMatchObject({ kind: "not_found" });
    const answered = { ...memory.detail, status: "answered" as const };
    memory.dependencies.operatorConsultations.findDetail = async () => answered;
    await expect(
      operatorConsultationMessageCreate(
        memory.dependencies,
        superAdmin,
        "consultation-1",
        "返事",
      ),
    ).rejects.toMatchObject({ kind: "conflict" });
  });

  it("validates and executes each valid answer once", async () => {
    const memory = memoryDependencies();
    await expect(
      operatorConsultationAnswer(
        memory.dependencies,
        superAdmin,
        "consultation-1",
        { body: "進めます", decision: "proceed", customerQuestion: null },
      ),
    ).resolves.toBeUndefined();
    expect(memory.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        actor: superAdmin,
        operatorConsultationId: "consultation-1",
        body: "進めます",
        decision: "proceed",
        customerQuestion: null,
      }),
    );
  });
});

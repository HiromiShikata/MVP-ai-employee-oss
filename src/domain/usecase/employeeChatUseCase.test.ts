import { describe, expect, it } from "vitest";
import type { EmployeeExternalServiceAccount } from "../entity/employeeExternalServiceAccount";
import { actorOf, chatTestWorld } from "./chatTestDoubles";
import {
  employeeChatGet,
  employeeChatScreenMessageSend,
  employeeChatSummaryList,
} from "./employeeChatUseCase";

const MEMBER = actorOf({
  id: "user-1",
  name: "中村",
  tenantId: "t1",
  permissions: ["task_request", "task_view"],
});
const VIEWER = actorOf({
  id: "user-3",
  tenantId: "t1",
  permissions: ["task_view"],
});
const NOBODY = actorOf({ id: "user-4", tenantId: "t1", permissions: [] });

function seedConnected(
  world: ReturnType<typeof chatTestWorld>,
  status: "connected" | "disconnected" = "connected",
) {
  const account: EmployeeExternalServiceAccount = {
    id: "acc-1",
    tenantId: "t1",
    employeeId: "emp-1",
    externalServiceId: "slack",
    externalUserId: "UAI",
    displayName: "AI社員",
    status,
    disconnectReason: status === "connected" ? null : "token_revoked",
    connectedAt: "2026-12-29T00:00:00.000Z",
    disconnectedAt: status === "connected" ? null : "2026-12-30T00:00:00.000Z",
    createdAt: "2026-12-29T00:00:00.000Z",
  };
  world.accounts.accounts.set(account.id, account);
  world.accounts.credentials.set(account.id, {
    accountId: account.id,
    tenantId: "t1",
    accessTokenCiphertext: "sealed:xoxp-access-1",
    refreshTokenCiphertext: null,
    accessTokenExpiresAt: "2026-12-31T00:00:00.000Z",
  });
  world.chats.rows.set("chat-1", {
    id: "chat-1",
    tenantId: "t1",
    employeeId: "emp-1",
    organizationId: "org-1",
    title: "general",
    externalChannelId: "C1",
    createdAt: "2026-12-29T00:00:00.000Z",
  });
}

describe("employee chat from the screen", () => {
  it("returns the queue position and Tokyo finish time in the same conversation", async () => {
    const world = chatTestWorld({
      reply: { kind: "task", title: "依頼", body: "内容" },
    });
    seedConnected(world);
    world.chat.taskStarter = {
      async start() {
        return {
          taskId: "task-1",
          position: 2,
          estimatedFinishAt: "2027-01-02T03:04:00.000Z",
        };
      },
    } as never;
    await employeeChatScreenMessageSend(world.dependencies, MEMBER, {
      chatId: "chat-1",
      body: "依頼",
    });
    expect(world.messages.rows.at(-1)?.body).toBe(
      "受けました。順番は 2 番目、終わる見込みは 1/2 12:04（日本時間）です。https://app.test/tasks/task-1",
    );
  });

  it("stores the message, posts it to the channel with the sender's name, and answers in both places", async () => {
    const world = chatTestWorld({
      reply: {
        kind: "task",
        title: "資料を作る",
        body: "資料を作ってください",
      },
    });
    seedConnected(world);
    const result = await employeeChatScreenMessageSend(
      world.dependencies,
      MEMBER,
      {
        chatId: "chat-1",
        body: "資料を作って",
      },
    );
    expect(result.message.senderUserId).toBe("user-1");
    expect(world.taskStarter.calls[0]).toMatchObject({
      actor: { id: "user-1" },
      title: "資料を作る",
    });
    expect(world.slack.posts[0]?.text).toBe("中村: 資料を作って");
    expect(world.slack.posts[1]?.text).toContain("受けました");
    expect(world.messages.rows.map((row) => row.senderKind)).toEqual([
      "user",
      "employee",
    ]);
  });

  it("keeps the message on screen when the account is disconnected, without posting to Slack", async () => {
    const world = chatTestWorld({
      reply: { kind: "question", reply: "確認します" },
    });
    seedConnected(world, "disconnected");
    await employeeChatScreenMessageSend(world.dependencies, MEMBER, {
      chatId: "chat-1",
      body: "こんにちは",
    });
    expect(world.slack.posts).toHaveLength(0);
    expect(world.messages.rows.map((row) => row.body)).toEqual([
      "こんにちは",
      "確認します",
    ]);
  });

  it("refuses a person without task_request, and an empty or oversized body", async () => {
    const world = chatTestWorld({});
    seedConnected(world);
    await expect(
      employeeChatScreenMessageSend(world.dependencies, VIEWER, {
        chatId: "chat-1",
        body: "x",
      }),
    ).rejects.toMatchObject({ kind: "forbidden" });
    await expect(
      employeeChatScreenMessageSend(world.dependencies, MEMBER, {
        chatId: "chat-1",
        body: "   ",
      }),
    ).rejects.toMatchObject({ kind: "invalid" });
    await expect(
      employeeChatScreenMessageSend(world.dependencies, MEMBER, {
        chatId: "chat-1",
        body: "あ".repeat(2001),
      }),
    ).rejects.toMatchObject({ kind: "invalid" });
  });

  it("does not show a chat to a person who lacks task_view, or a chat of another company", async () => {
    const world = chatTestWorld({});
    seedConnected(world);
    await expect(
      employeeChatGet(world.dependencies, NOBODY, "chat-1"),
    ).rejects.toMatchObject({ kind: "forbidden" });
    const otherCompany = actorOf({
      id: "user-9",
      tenantId: "t2",
      permissions: ["task_view"],
    });
    await expect(
      employeeChatGet(world.dependencies, otherCompany, "chat-1"),
    ).rejects.toMatchObject({
      kind: "not_found",
    });
  });

  it("returns the chat with its messages and the account state", async () => {
    const world = chatTestWorld({ reply: { kind: "question", reply: "はい" } });
    seedConnected(world);
    await employeeChatScreenMessageSend(world.dependencies, MEMBER, {
      chatId: "chat-1",
      body: "質問です",
    });
    const view = await employeeChatGet(world.dependencies, VIEWER, "chat-1");
    expect(view.chat.externalChannelId).toBe("C1");
    expect(view.messages.map((row) => row.body)).toEqual(["質問です", "はい"]);
    expect(view.account?.status).toBe("connected");
  });

  it("gives the chat list the speaker of its last message: no user for the AI employee's reply", async () => {
    const world = chatTestWorld({ reply: { kind: "question", reply: "はい" } });
    seedConnected(world);
    await employeeChatScreenMessageSend(world.dependencies, MEMBER, {
      chatId: "chat-1",
      body: "質問です",
    });
    const list = await employeeChatSummaryList(
      world.dependencies,
      VIEWER,
      null,
    );
    expect(list.items[0]?.lastMessage).toEqual({
      body: "はい",
      createdAt: expect.any(String),
      senderKind: "employee",
      senderUserId: null,
    });
  });
});

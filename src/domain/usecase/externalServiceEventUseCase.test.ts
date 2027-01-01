import { describe, expect, it } from "vitest";
import type { EmployeeChat } from "../entity/employeeChat";
import type { EmployeeChatMessage } from "../entity/employeeChatMessage";
import type { EmployeeExternalServiceAccount } from "../entity/employeeExternalServiceAccount";
import { actorOf, type ChatTestWorld, chatTestWorld } from "./chatTestDoubles";
import {
  backfillQuestionText,
  employeeChatBackfill,
} from "./employeeChatBackfillUseCase";
import {
  type ExternalServiceMessageEvent,
  externalServiceMessageEventHandle,
} from "./externalServiceEventUseCase";

const AI_USER = "UAI";
const RECEIVED_AT = "2026-12-30T01:00:00.000Z";
const AI_MESSAGE_TS = "1700000000.000050";

function seedWorld(world: ChatTestWorld): void {
  const account: EmployeeExternalServiceAccount = {
    id: "acc-1",
    tenantId: "t1",
    employeeId: "emp-1",
    externalServiceId: "slack",
    externalUserId: AI_USER,
    displayName: "AI社員A",
    status: "connected",
    disconnectReason: null,
    connectedAt: RECEIVED_AT,
    disconnectedAt: null,
    createdAt: RECEIVED_AT,
  };
  world.accounts.accounts.set(account.id, account);
  world.accounts.credentials.set(account.id, {
    accountId: account.id,
    tenantId: "t1",
    accessTokenCiphertext: "sealed:xoxp-access-1",
    refreshTokenCiphertext: "sealed:xoxe-refresh-1",
    accessTokenExpiresAt: "2026-12-31T00:00:00.000Z",
  });
  const chat: EmployeeChat = {
    id: "chat-1",
    tenantId: "t1",
    employeeId: "emp-1",
    organizationId: "org-1",
    title: "general",
    externalChannelId: "C1",
    createdAt: RECEIVED_AT,
  };
  world.chats.rows.set(chat.id, chat);
  const aiMessage: EmployeeChatMessage = {
    id: "ai-1",
    tenantId: "t1",
    employeeChatId: "chat-1",
    senderKind: "employee",
    externalServiceId: "slack",
    externalMessageId: AI_MESSAGE_TS,
    externalThreadId: null,
    externalSenderId: AI_USER,
    senderUserId: null,
    body: "こんにちは",
    taskId: null,
    createdAt: RECEIVED_AT,
  };
  world.messages.rows.push(aiMessage);
  world.userAccounts.rows.push({
    id: "ua-1",
    tenantId: "t1",
    userId: "user-1",
    externalServiceId: "slack",
    externalUserId: "U1",
    linkedAt: RECEIVED_AT,
  });
  world.userAccounts.rows.push({
    id: "ua-2",
    tenantId: "t1",
    userId: "user-2",
    externalServiceId: "slack",
    externalUserId: "U2",
    linkedAt: RECEIVED_AT,
  });
  world.sessionActors.set(
    "user-1",
    actorOf({ id: "user-1", tenantId: "t1", permissions: ["task_request"] }),
  );
  world.sessionActors.set(
    "user-2",
    actorOf({ id: "user-2", tenantId: "t1", permissions: [] }),
  );
}

function eventOf(
  overrides: Partial<ExternalServiceMessageEvent>,
): ExternalServiceMessageEvent {
  return {
    externalServiceId: "slack",
    eventId: "Ev1",
    receivedAt: RECEIVED_AT,
    authorizedExternalUserId: AI_USER,
    channelId: "C1",
    isDirectMessage: false,
    senderExternalUserId: "U1",
    text: `<@${AI_USER}> この不具合を直して`,
    ts: "1700000000.000100",
    threadTs: null,
    subtype: null,
    ...overrides,
  };
}

describe("externalServiceMessageEventHandle", () => {
  it("retries a message after the reply writer failed", async () => {
    const world = chatTestWorld({
      reply: { kind: "question", reply: "承知しました" },
    });
    seedWorld(world);
    let fail = true;
    world.replyWriter.respond = async (input) => {
      world.replyWriter.calls.push(input);
      if (fail) {
        fail = false;
        throw new Error("reply generation failed");
      }
      return { kind: "question", reply: "承知しました" };
    };

    await expect(
      externalServiceMessageEventHandle(world.dependencies, eventOf({})),
    ).rejects.toThrow("Slack employee responses failed");
    const retry = await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({}),
    );

    expect(retry).toBe("responded");
    expect(world.slack.posts).toHaveLength(1);
    expect(world.slack.posts[0]?.text).toBe("承知しました");
  });

  it("deduplicates a successfully handled event without another reply or task", async () => {
    const world = chatTestWorld({
      reply: { kind: "task", title: "不具合を直す", body: "直してください" },
    });
    seedWorld(world);
    const event = eventOf({});

    expect(
      await externalServiceMessageEventHandle(world.dependencies, event),
    ).toBe("responded");
    expect(
      await externalServiceMessageEventHandle(world.dependencies, event),
    ).toBe("duplicate_event");
    expect(world.taskStarter.calls).toHaveLength(1);
    expect(world.slack.posts).toHaveLength(1);
  });

  it("retries the reply without starting another task after posting failed", async () => {
    const world = chatTestWorld({
      reply: { kind: "task", title: "不具合を直す", body: "直してください" },
    });
    seedWorld(world);
    let fail = true;
    const postMessage = world.slack.postMessage.bind(world.slack);
    world.slack.postMessage = async (input) => {
      if (fail) {
        fail = false;
        throw new Error("reply posting failed");
      }
      return postMessage(input);
    };

    await expect(
      externalServiceMessageEventHandle(world.dependencies, eventOf({})),
    ).rejects.toThrow("Slack employee responses failed");
    const retry = await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({}),
    );

    expect(retry).toBe("responded");
    expect(world.taskStarter.calls).toHaveLength(1);
    expect(world.slack.posts).toHaveLength(1);
    expect(world.slack.posts[0]?.text).toContain("順番は 1 番目です");
    expect(world.slack.posts[0]?.text).toContain(
      "https://app.test/tasks/task-1",
    );
  });

  it("retries only the employee whose response failed", async () => {
    const world = chatTestWorld({
      reply: { kind: "question", reply: "承知しました" },
    });
    seedWorld(world);
    world.accounts.accounts.set("acc-2", {
      id: "acc-2",
      tenantId: "t1",
      employeeId: "emp-2",
      externalServiceId: "slack",
      externalUserId: "UBI",
      displayName: "AI社員B",
      status: "connected",
      disconnectReason: null,
      connectedAt: RECEIVED_AT,
      disconnectedAt: null,
      createdAt: RECEIVED_AT,
    });
    world.accounts.credentials.set("acc-2", {
      accountId: "acc-2",
      tenantId: "t1",
      accessTokenCiphertext: "sealed:xoxp-access-2",
      refreshTokenCiphertext: "sealed:xoxe-refresh-2",
      accessTokenExpiresAt: "2026-12-31T00:00:00.000Z",
    });
    world.accounts.targets.push(
      { tenantId: "t1", accountId: "acc-1", externalChannelId: "C1" },
      { tenantId: "t1", accountId: "acc-2", externalChannelId: "C1" },
    );
    world.chats.rows.set("chat-2", {
      id: "chat-2",
      tenantId: "t1",
      employeeId: "emp-2",
      organizationId: "org-1",
      title: "general",
      externalChannelId: "C1",
      createdAt: RECEIVED_AT,
    });
    let fail = true;
    world.replyWriter.respond = async (input) => {
      world.replyWriter.calls.push(input);
      if (input.employeeId === "emp-2" && fail) {
        fail = false;
        throw new Error("employee B failed");
      }
      return { kind: "question", reply: `返信 ${input.employeeId}` };
    };

    await expect(
      externalServiceMessageEventHandle(
        world.dependencies,
        eventOf({ text: "<@UBI> 先に <@UAI> 後に対応して", eventId: "Ev-two" }),
      ),
    ).rejects.toThrow("Slack employee responses failed");
    const retry = await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({ text: "<@UBI> 先に <@UAI> 後に対応して", eventId: "Ev-two" }),
    );

    expect(retry).toBe("responded");
    expect(world.replyWriter.calls.map((call) => call.employeeId)).toEqual([
      "emp-2",
      "emp-1",
      "emp-2",
    ]);
    expect(world.slack.posts.map((post) => post.text)).toEqual([
      "返信 emp-1",
      "返信 emp-2",
    ]);
  });

  it("allows a stale in-progress delivery to retry but suppresses a recent one", async () => {
    const world = chatTestWorld({
      reply: { kind: "question", reply: "承知しました" },
    });
    seedWorld(world);
    let first = true;
    world.replyWriter.respond = async (input) => {
      world.replyWriter.calls.push(input);
      if (first) {
        first = false;
        return new Promise(() => {});
      }
      return { kind: "question", reply: "承知しました" };
    };

    const pending = externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({}),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(world.replyWriter.calls).toHaveLength(1);

    world.clock.current = new Date("2026-12-30T01:00:03.000Z");
    expect(
      await externalServiceMessageEventHandle(
        world.dependencies,
        eventOf({ receivedAt: "2026-12-30T01:00:03.000Z" }),
      ),
    ).toBe("duplicate_event");
    expect(world.slack.posts).toHaveLength(0);

    world.clock.current = new Date("2026-12-30T01:05:01.000Z");
    const retry = await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({ receivedAt: "2026-12-30T01:05:01.000Z" }),
    );

    expect(retry).toBe("responded");
    expect(world.slack.posts).toHaveLength(1);
    void pending;
  });

  it("answers every employee mentioned in one message exactly once", async () => {
    const world = chatTestWorld({
      reply: { kind: "task", title: "対応", body: "対応する" },
    });
    seedWorld(world);
    world.accounts.accounts.set("acc-2", {
      id: "acc-2",
      tenantId: "t1",
      employeeId: "emp-2",
      externalServiceId: "slack",
      externalUserId: "UBI",
      displayName: "AI社員B",
      status: "connected",
      disconnectReason: null,
      connectedAt: RECEIVED_AT,
      disconnectedAt: null,
      createdAt: RECEIVED_AT,
    });
    world.accounts.credentials.set("acc-2", {
      accountId: "acc-2",
      tenantId: "t1",
      accessTokenCiphertext: "sealed:xoxp-access-2",
      refreshTokenCiphertext: "sealed:xoxe-refresh-2",
      accessTokenExpiresAt: "2026-12-31T00:00:00.000Z",
    });
    world.accounts.targets.push(
      { tenantId: "t1", accountId: "acc-1", externalChannelId: "C1" },
      { tenantId: "t1", accountId: "acc-2", externalChannelId: "C1" },
    );
    world.chats.rows.set("chat-2", {
      id: "chat-2",
      tenantId: "t1",
      employeeId: "emp-2",
      organizationId: "org-1",
      title: "general",
      externalChannelId: "C1",
      createdAt: RECEIVED_AT,
    });
    const outcome = await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({ text: "<@UBI> 先に <@UAI> 後に対応して", eventId: "Ev-two" }),
    );
    expect(outcome).toBe("responded");
    expect(world.taskStarter.calls.map((call) => call.employeeId)).toEqual([
      "emp-2",
      "emp-1",
    ]);
    expect(world.slack.posts).toHaveLength(2);
    await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({
        text: "<@UBI> 先に <@UAI> 後に対応して",
        eventId: "Ev-two-redelivery",
      }),
    );
    expect(world.taskStarter.calls).toHaveLength(2);
    expect(world.slack.posts).toHaveLength(2);
  });
  it.each([
    {
      name: "ignores a delivery it already recorded",
      first: eventOf({}),
      second: eventOf({ ts: "1700000000.000200" }),
      expected: "duplicate_event",
    },
    {
      name: "answers a mentioned employee even when the sole authorization is not that employee",
      first: eventOf({ authorizedExternalUserId: "UNKNOWN" }),
      expected: "responded",
    },
    {
      name: "ignores a channel that the employee has not been given",
      first: eventOf({ channelId: "C9" }),
      expected: "not_target_channel",
    },
    {
      name: "ignores system messages such as joins",
      first: eventOf({ subtype: "channel_join" }),
      expected: "system_message",
    },
    {
      name: "ignores the employee's own posts",
      first: eventOf({ senderExternalUserId: AI_USER }),
      expected: "own_message",
    },
    {
      name: "ignores a message that is not addressed to the employee",
      first: eventOf({ text: "ランチどうですか", ts: "1700000000.000300" }),
      expected: "not_addressed",
    },
    {
      name: "does not turn a message from a person who has no linked account into a task",
      first: eventOf({ senderExternalUserId: "U9", eventId: "Ev9" }),
      expected: "unregistered_sender",
    },
    {
      name: "does not turn a message from a person without task_request into a task",
      first: eventOf({ senderExternalUserId: "U2", eventId: "Ev2" }),
      expected: "no_permission",
    },
    {
      name: "starts a task for a mention from a registered person",
      first: eventOf({}),
      expected: "responded",
    },
    {
      name: "starts a task for a direct message without a mention",
      first: eventOf({
        isDirectMessage: true,
        text: "資料を作って",
        channelId: "C1",
      }),
      expected: "responded",
    },
    {
      name: "answers a reply inside a thread the employee started",
      first: eventOf({
        text: "続けて",
        threadTs: AI_MESSAGE_TS,
        ts: "1700000000.000400",
      }),
      expected: "responded",
    },
  ])("$name", async ({ first, second, expected }) => {
    const world = chatTestWorld({
      reply: { kind: "task", title: "不具合を直す", body: "直してください" },
    });
    seedWorld(world);
    const outcome = await externalServiceMessageEventHandle(
      world.dependencies,
      first,
    );
    if (second) {
      expect(
        await externalServiceMessageEventHandle(world.dependencies, second),
      ).toBe(expected);
    } else {
      expect(outcome).toBe(expected);
    }
  });

  it("starts exactly one task, links it to the message, and acknowledges in the thread", async () => {
    const world = chatTestWorld({
      reply: { kind: "task", title: "不具合を直す", body: "直してください" },
    });
    seedWorld(world);
    expect(
      await externalServiceMessageEventHandle(world.dependencies, eventOf({})),
    ).toBe("responded");
    expect(world.taskStarter.calls).toHaveLength(1);
    expect(world.taskStarter.calls[0]).toMatchObject({
      tenantId: "t1",
      actor: { id: "user-1" },
      employeeId: "emp-1",
      organizationId: "org-1",
      title: "不具合を直す",
      body: "直してください",
    });
    const inbound = world.messages.rows.find(
      (row) => row.senderKind === "user",
    );
    expect(inbound?.taskId).toBe("task-1");
    expect(inbound?.senderUserId).toBe("user-1");
    const ack = world.slack.posts[0];
    expect(ack?.threadTs).toBe("1700000000.000100");
    expect(ack?.text).toContain("受けました");
    expect(ack?.text).toContain("https://app.test/tasks/task-1");
  });

  it("does not start a second task when the same message arrives again under a new event id", async () => {
    const world = chatTestWorld({
      reply: { kind: "task", title: "不具合を直す", body: "直してください" },
    });
    seedWorld(world);
    await externalServiceMessageEventHandle(world.dependencies, eventOf({}));
    expect(
      await externalServiceMessageEventHandle(
        world.dependencies,
        eventOf({ eventId: "Ev1b" }),
      ),
    ).toBe("duplicate_message");
    expect(world.taskStarter.calls).toHaveLength(1);
  });

  it("answers a question without starting a task", async () => {
    const world = chatTestWorld({
      reply: { kind: "question", reply: "資料にある範囲で答えます" },
    });
    seedWorld(world);
    expect(
      await externalServiceMessageEventHandle(world.dependencies, eventOf({})),
    ).toBe("responded");
    expect(world.taskStarter.calls).toHaveLength(0);
    expect(world.slack.posts[0]?.text).toBe("資料にある範囲で答えます");
  });

  it("stores nothing for an ignored or unregistered message", async () => {
    const world = chatTestWorld({ reply: { kind: "question", reply: "x" } });
    seedWorld(world);
    const before = world.messages.rows.length;
    await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({ senderExternalUserId: "U9", eventId: "Ev9" }),
    );
    await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({ text: "ランチ", eventId: "Ev3" }),
    );
    expect(world.messages.rows).toHaveLength(before);
    expect(world.replyWriter.calls).toHaveLength(0);
  });
});

describe("first contact from a person with no linked account", () => {
  it("replies once with the sign-in link in the thread and starts nothing", async () => {
    const world = chatTestWorld({
      reply: { kind: "task", title: "不具合", body: "直す" },
    });
    seedWorld(world);
    const first = await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({ senderExternalUserId: "U9", eventId: "Ev9" }),
    );
    const second = await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({
        senderExternalUserId: "U9",
        eventId: "Ev10",
        ts: "1700000000.000400",
      }),
    );
    expect(first).toBe("unregistered_sender");
    expect(second).toBe("unregistered_sender");
    expect(world.slack.posts).toHaveLength(1);
    expect(world.slack.posts[0]).toMatchObject({
      channelId: "C1",
      threadTs: "1700000000.000100",
    });
    expect(world.slack.posts[0].text).toContain("https://app.test/login");
    expect(world.taskStarter.calls).toHaveLength(0);
  });

  it("replies once to each new person", async () => {
    const world = chatTestWorld({});
    seedWorld(world);
    await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({ senderExternalUserId: "U9", eventId: "Ev9" }),
    );
    await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({ senderExternalUserId: "U8", eventId: "Ev8" }),
    );
    expect(world.slack.posts).toHaveLength(2);
  });
});

describe("starting the requests that arrived while the connection was down", () => {
  it("takes direct messages once without requiring a mention or asking twice", async () => {
    const world = chatTestWorld({
      reply: { kind: "question", reply: "確認します" },
    });
    seedWorld(world);
    world.chats.rows.set("direct-1", {
      id: "direct-1",
      tenantId: "t1",
      employeeId: "emp-1",
      organizationId: "org-1",
      title: "1 対 1",
      externalChannelId: "D1",
      directUserId: "user-1",
      createdAt: RECEIVED_AT,
    });
    world.slack.histories.D1 = [
      {
        ts: "1700000000.000010",
        senderId: "U1",
        text: "メンションなしの依頼",
        threadTs: null,
        subtype: null,
      },
    ];
    const account = world.accounts.accounts.get("acc-1");
    if (!account) throw new Error("account missing");
    await world.accounts.enqueueBackfill({
      id: "backfill-1",
      tenantId: "t1",
      accountId: account.id,
      channelId: "D1",
      disconnectedAt: "2026-12-30T00:00:00.000Z",
      createdAt: RECEIVED_AT,
    });
    const first = await employeeChatBackfill(
      world.dependencies,
      account,
      "2026-12-30T00:00:00.000Z",
      "D1",
    );
    expect(first).toMatchObject({ askedChats: 1, pendingMessages: 1 });
    await world.accounts.completeBackfill("backfill-1");
    const second = await employeeChatBackfill(
      world.dependencies,
      account,
      "2026-12-30T00:00:00.000Z",
      "D1",
    );
    expect(second).toEqual({ askedChats: 0, pendingMessages: 0 });
    expect(
      world.messages.rows.filter(
        (row) => row.employeeChatId === "direct-1" && row.senderKind === "user",
      ),
    ).toHaveLength(1);
    expect(world.slack.posts).toHaveLength(1);
  });

  function seedPendingRequests(world: ChatTestWorld): void {
    seedWorld(world);
    const question: EmployeeChatMessage = {
      id: "question-1",
      tenantId: "t1",
      employeeChatId: "chat-1",
      senderKind: "employee",
      externalServiceId: "slack",
      externalMessageId: "1700000000.000090",
      externalThreadId: null,
      externalSenderId: AI_USER,
      senderUserId: null,
      body: backfillQuestionText(2),
      taskId: null,
      createdAt: RECEIVED_AT,
    };
    const pending = (id: string, ts: string, body: string) =>
      ({
        id,
        tenantId: "t1",
        employeeChatId: "chat-1",
        senderKind: "user",
        externalServiceId: "slack",
        externalMessageId: ts,
        externalThreadId: null,
        externalSenderId: "U1",
        senderUserId: null,
        body,
        taskId: null,
        createdAt: "2026-12-30T01:00:01.000Z",
      }) satisfies EmployeeChatMessage;
    world.messages.rows.push(
      question,
      pending("old-1", "1700000000.000010", "旧い依頼A"),
      pending("old-2", "1700000000.000020", "旧い依頼B"),
    );
  }

  it("starts each pending request once when the owner's registered person approves", async () => {
    const world = chatTestWorld({
      reply: { kind: "task", title: "依頼", body: "進める" },
      actors: [
        actorOf({
          id: "user-1",
          tenantId: "t1",
          permissions: ["task_request"],
        }),
      ],
    });
    seedPendingRequests(world);
    const outcome = await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({
        text: `<@${AI_USER}> 着手してよい`,
        ts: "1700000000.000300",
      }),
    );
    expect(outcome).toBe("backfill_started");
    expect(
      world.taskStarter.calls.map((call) => call.sourceEmployeeChatMessageId),
    ).toEqual(["old-1", "old-2"]);
    expect(world.messages.rows.find((row) => row.id === "old-1")?.taskId).toBe(
      "task-1",
    );
    expect(world.messages.rows.find((row) => row.id === "old-2")?.taskId).toBe(
      "task-2",
    );
    expect(world.slack.posts.map((post) => post.threadTs)).toEqual([
      "1700000000.000010",
      "1700000000.000020",
      "1700000000.000300",
    ]);
  });

  it("does not start the same requests again on a later approval", async () => {
    const world = chatTestWorld({
      reply: { kind: "task", title: "依頼", body: "進める" },
      actors: [
        actorOf({
          id: "user-1",
          tenantId: "t1",
          permissions: ["task_request"],
        }),
      ],
    });
    seedPendingRequests(world);
    await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({ text: `<@${AI_USER}> 着手してよい`, ts: "1700000000.000300" }),
    );
    const again = await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({
        text: `<@${AI_USER}> 着手してよい`,
        eventId: "Ev-again",
        ts: "1700000000.000500",
      }),
    );
    expect(again).toBe("responded");
    const startedRequests = world.taskStarter.calls.filter((call) =>
      call.sourceEmployeeChatMessageId.startsWith("old-"),
    );
    expect(
      startedRequests.map((call) => call.sourceEmployeeChatMessageId),
    ).toEqual(["old-1", "old-2"]);
  });

  it("treats a message that is not an approval as an ordinary message", async () => {
    const world = chatTestWorld({
      reply: { kind: "question", reply: "承知しました" },
      actors: [
        actorOf({
          id: "user-1",
          tenantId: "t1",
          permissions: ["task_request"],
        }),
      ],
    });
    seedPendingRequests(world);
    const outcome = await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({ text: `<@${AI_USER}> 別件です`, ts: "1700000000.000300" }),
    );
    expect(outcome).toBe("responded");
    expect(world.taskStarter.calls).toHaveLength(0);
    expect(
      world.messages.rows.find((row) => row.id === "old-1")?.taskId,
    ).toBeNull();
  });

  it("starts only the approving person's missed requests", async () => {
    const world = chatTestWorld({
      reply: { kind: "task", title: "依頼", body: "進める" },
      actors: [
        actorOf({
          id: "user-1",
          tenantId: "t1",
          permissions: ["task_request"],
        }),
        actorOf({
          id: "user-2",
          tenantId: "t1",
          permissions: ["task_request"],
        }),
      ],
    });
    seedPendingRequests(world);
    world.chats.rows.set("direct-2", {
      id: "direct-2",
      tenantId: "t1",
      employeeId: "emp-1",
      organizationId: "org-1",
      title: "1 対 1",
      externalChannelId: "D2",
      directUserId: "user-2",
      createdAt: RECEIVED_AT,
    });
    world.messages.rows.push({
      id: "other-person-request",
      tenantId: "t1",
      employeeChatId: "direct-2",
      senderKind: "user",
      externalServiceId: "slack",
      externalMessageId: "1700000000.000030",
      externalThreadId: null,
      externalSenderId: "U2",
      senderUserId: null,
      body: "別の人の依頼",
      taskId: null,
      createdAt: RECEIVED_AT,
    });
    await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({ text: `<@${AI_USER}> 着手してよい`, ts: "1700000000.000300" }),
    );
    expect(
      world.taskStarter.calls.map((call) => call.sourceEmployeeChatMessageId),
    ).toEqual(["old-1", "old-2"]);
    expect(
      world.messages.rows.find((row) => row.id === "other-person-request")
        ?.taskId,
    ).toBeNull();
  });

  it("routes an approval-like message normally when it is not answering a pending question", async () => {
    const world = chatTestWorld({
      reply: { kind: "question", reply: "承知しました" },
      actors: [
        actorOf({
          id: "user-1",
          tenantId: "t1",
          permissions: ["task_request"],
        }),
      ],
    });
    seedPendingRequests(world);
    const outcome = await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({ text: "着手してよいです", ts: "1700000000.000300" }),
    );
    expect(outcome).toBe("not_addressed");
    expect(world.taskStarter.calls).toHaveLength(0);
    expect(world.slack.posts).toHaveLength(0);
  });

  it("answers an approval-like direct message normally when no question is pending there", async () => {
    const world = chatTestWorld({
      reply: { kind: "question", reply: "承知しました" },
      actors: [
        actorOf({
          id: "user-1",
          tenantId: "t1",
          permissions: ["task_request"],
        }),
      ],
    });
    seedPendingRequests(world);
    const outcome = await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({
        isDirectMessage: true,
        channelId: "D1",
        text: "着手してよいです",
        ts: "1700000000.000300",
      }),
    );
    expect(outcome).toBe("responded");
    expect(world.taskStarter.calls).toHaveLength(0);
    expect(world.slack.posts).toHaveLength(1);
  });

  it("does not prompt an unregistered person who did not address the employee", async () => {
    const world = chatTestWorld({});
    seedWorld(world);
    const outcome = await externalServiceMessageEventHandle(
      world.dependencies,
      eventOf({
        senderExternalUserId: "U9",
        text: "着手してよいです",
        ts: "1700000000.000300",
      }),
    );
    expect(outcome).toBe("not_addressed");
    expect(world.slack.posts).toHaveLength(0);
  });
});

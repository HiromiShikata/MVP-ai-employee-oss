import { describe, expect, it } from "vitest";
import {
  type ChatMessageView,
  chatListLastMessageOf,
  chatThreadMessagesOf,
} from "./chatThread";

const base = {
  actorId: "user-1",
  actorName: "志方裕美",
  employee: { id: "employee-1", name: "AI社員の名前", photoKey: null },
};

function message(
  overrides: Partial<ChatMessageView> & Pick<ChatMessageView, "id">,
): ChatMessageView {
  return {
    senderKind: "user",
    senderUserId: "user-1",
    externalServiceId: null,
    body: "本文",
    taskId: null,
    createdAt: "2027-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("chatThreadMessagesOf speaker", () => {
  it.each([
    {
      name: "user's own web message shows the user name",
      message: message({
        id: "m1",
        senderKind: "user",
        senderUserId: "user-1",
      }),
      speaker: "you",
      speakerName: "志方裕美",
    },
    {
      name: "AI employee message shows the customer-set employee name",
      message: message({
        id: "m2",
        senderKind: "employee",
        senderUserId: null,
      }),
      speaker: "employee",
      speakerName: "AI社員の名前",
    },
    {
      name: "message from another member shows the fallback label",
      message: message({ id: "m3", senderUserId: "user-2" }),
      speaker: "other",
      speakerName: "相手",
    },
  ])("$name", ({ message, speaker, speakerName }) => {
    const [result] = chatThreadMessagesOf({ ...base, messages: [message] });
    expect(result?.speaker).toBe(speaker);
    expect(result?.speakerName).toBe(speakerName);
  });
});

describe("chatThreadMessagesOf speaker photo", () => {
  it.each([
    {
      name: "AI employee message with a photo shows the employee photo",
      employee: { id: "employee-1", name: "AI社員の名前", photoKey: "p1" },
      message: message({
        id: "m1",
        senderKind: "employee",
        senderUserId: null,
      }),
      speakerPhotoUrl: "/api/employees/employee-1/photo",
    },
    {
      name: "AI employee message without a photo has no photo",
      employee: { id: "employee-1", name: "AI社員の名前", photoKey: null },
      message: message({
        id: "m2",
        senderKind: "employee",
        senderUserId: null,
      }),
      speakerPhotoUrl: null,
    },
    {
      name: "user message has no employee photo",
      employee: { id: "employee-1", name: "AI社員の名前", photoKey: "p1" },
      message: message({ id: "m3", senderUserId: "user-1" }),
      speakerPhotoUrl: null,
    },
  ])("$name", ({ employee, message, speakerPhotoUrl }) => {
    const [result] = chatThreadMessagesOf({
      ...base,
      employee,
      messages: [message],
    });
    expect(result?.speakerPhotoUrl).toBe(speakerPhotoUrl);
  });
});

describe("chatListLastMessageOf speaker", () => {
  it.each([
    {
      name: "no message has no last speaker",
      lastMessage: null,
      speakerName: undefined,
    },
    {
      name: "last message from the user shows the user name",
      lastMessage: {
        body: "締切は金曜です",
        createdAt: "2027-01-01T00:00:00.000Z",
        senderKind: "user" as const,
        senderUserId: "user-1",
      },
      speakerName: "志方裕美",
    },
    {
      name: "last message from the employee shows the customer-set employee name",
      lastMessage: {
        body: "受けました",
        createdAt: "2027-01-01T00:00:00.000Z",
        senderKind: "employee" as const,
        senderUserId: null,
      },
      speakerName: "AI社員の名前",
    },
    {
      name: "last message from another member shows the fallback label",
      lastMessage: {
        body: "確認します",
        createdAt: "2027-01-01T00:00:00.000Z",
        senderKind: "user" as const,
        senderUserId: "user-2",
      },
      speakerName: "相手",
    },
  ])("$name", ({ lastMessage, speakerName }) => {
    const result = chatListLastMessageOf({
      lastMessage,
      actorId: "user-1",
      actorName: "志方裕美",
      employee: { id: "employee-1", name: "AI社員の名前", photoKey: null },
    });
    expect(result?.speakerName).toBe(speakerName);
    expect(result?.body ?? null).toBe(lastMessage?.body ?? null);
  });
});

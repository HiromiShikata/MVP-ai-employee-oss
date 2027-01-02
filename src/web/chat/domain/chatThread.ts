export type ChatThreadMessage = {
  id: string;
  speaker: "you" | "employee" | "other";
  speakerName: string;
  speakerPhotoUrl: string | null;
  body: string;
  sourceLabel: string;
  taskHref: string | null;
  createdAt: string;
};

export type ChatMessageView = {
  id: string;
  senderKind: "user" | "employee";
  senderUserId: string | null;
  externalServiceId: string | null;
  body: string;
  taskId: string | null;
  createdAt: string;
};

export type ChatSpeakerEmployee = {
  id: string;
  name: string;
  photoKey: string | null;
};

export function chatTimeLabel(createdAt: string): string {
  return new Date(createdAt).toLocaleString("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function chatSpeakerOf(input: {
  message: Pick<ChatMessageView, "senderKind" | "senderUserId">;
  actorId: string;
}): ChatThreadMessage["speaker"] {
  if (input.message.senderKind === "employee") return "employee";
  return input.message.senderUserId === input.actorId ? "you" : "other";
}

export function chatSpeakerNameOf(input: {
  speaker: ChatThreadMessage["speaker"];
  actorName: string;
  employee: ChatSpeakerEmployee;
}): string {
  if (input.speaker === "you") return input.actorName;
  if (input.speaker === "employee") return input.employee.name;
  return "相手";
}

export function chatSpeakerPhotoUrlOf(input: {
  speaker: ChatThreadMessage["speaker"];
  employee: ChatSpeakerEmployee;
}): string | null {
  return input.speaker === "employee" && input.employee.photoKey !== null
    ? `/api/employees/${input.employee.id}/photo`
    : null;
}

export function chatThreadMessagesOf(input: {
  messages: ChatMessageView[];
  actorId: string;
  actorName: string;
  employee: ChatSpeakerEmployee;
}): ChatThreadMessage[] {
  return [...input.messages]
    .sort((left, right) => {
      const createdAt = left.createdAt.localeCompare(right.createdAt);
      return createdAt === 0 ? left.id.localeCompare(right.id) : createdAt;
    })
    .map((message) => {
      const speaker = chatSpeakerOf({
        message,
        actorId: input.actorId,
      });
      return {
        id: message.id,
        speaker,
        speakerName: chatSpeakerNameOf({
          speaker,
          actorName: input.actorName,
          employee: input.employee,
        }),
        speakerPhotoUrl: chatSpeakerPhotoUrlOf({
          speaker,
          employee: input.employee,
        }),
        body: message.body,
        sourceLabel: message.externalServiceId === null ? "画面" : "Slack",
        taskHref: message.taskId ? `/tasks/${message.taskId}` : null,
        createdAt: chatTimeLabel(message.createdAt),
      };
    });
}

export function chatListLastMessageOf(input: {
  lastMessage: {
    body: string;
    createdAt: string;
    senderKind: ChatMessageView["senderKind"];
    senderUserId: string | null;
  } | null;
  actorId: string;
  actorName: string;
  employee: ChatSpeakerEmployee;
}): { body: string; createdAt: string; speakerName: string } | null {
  if (input.lastMessage === null) return null;
  const speaker = chatSpeakerOf({
    message: input.lastMessage,
    actorId: input.actorId,
  });
  return {
    body: input.lastMessage.body,
    createdAt: input.lastMessage.createdAt,
    speakerName: chatSpeakerNameOf({
      speaker,
      actorName: input.actorName,
      employee: input.employee,
    }),
  };
}

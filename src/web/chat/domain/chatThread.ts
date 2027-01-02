export type ChatThreadMessage = {
  id: string;
  speaker: "you" | "employee" | "other";
  speakerName: string;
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

export function chatTimeLabel(createdAt: string): string {
  return new Date(createdAt).toLocaleString("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function chatThreadMessagesOf(input: {
  messages: ChatMessageView[];
  actorId: string;
  actorName: string;
  employeeName: string;
}): ChatThreadMessage[] {
  return [...input.messages]
    .sort((left, right) => {
      const createdAt = left.createdAt.localeCompare(right.createdAt);
      return createdAt === 0 ? left.id.localeCompare(right.id) : createdAt;
    })
    .map((message) => {
      const speaker: ChatThreadMessage["speaker"] =
        message.senderKind === "employee"
          ? "employee"
          : message.senderUserId === input.actorId
            ? "you"
            : "other";
      return {
        id: message.id,
        speaker,
        speakerName:
          speaker === "you"
            ? input.actorName
            : speaker === "employee"
              ? input.employeeName
              : "相手",
        body: message.body,
        sourceLabel: message.externalServiceId === null ? "画面" : "Slack",
        taskHref: message.taskId ? `/tasks/${message.taskId}` : null,
        createdAt: chatTimeLabel(message.createdAt),
      };
    });
}

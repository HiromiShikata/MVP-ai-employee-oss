export type ExternalChatMessageRouteInput = {
  isDirectMessage: boolean;
  senderExternalUserId: string;
  employeeExternalUserId: string;
  text: string;
  threadTs: string | null;
  subtype: string | null;
  employeeExternalMessageIds: string[];
};

export type ExternalChatMessageRoute =
  | { kind: "respond" }
  | {
      kind: "ignore";
      reason: "own_message" | "system_message" | "not_addressed";
    };

export function externalChatMessageRoute(
  input: ExternalChatMessageRouteInput,
): ExternalChatMessageRoute {
  if (input.senderExternalUserId === input.employeeExternalUserId) {
    return { kind: "ignore", reason: "own_message" };
  }
  if (input.subtype !== null) {
    return { kind: "ignore", reason: "system_message" };
  }
  if (input.isDirectMessage) return { kind: "respond" };
  if (input.text.includes(`<@${input.employeeExternalUserId}>`)) {
    return { kind: "respond" };
  }
  if (
    input.threadTs !== null &&
    input.employeeExternalMessageIds.includes(input.threadTs)
  ) {
    return { kind: "respond" };
  }
  return { kind: "ignore", reason: "not_addressed" };
}

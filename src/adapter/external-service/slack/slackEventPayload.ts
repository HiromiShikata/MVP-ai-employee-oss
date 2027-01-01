import type { ExternalServiceMessageEvent } from "../../../domain/usecase/externalServiceEventUseCase";

export type SlackEventEnvelope = {
  type?: unknown;
  challenge?: unknown;
  event_id?: unknown;
  authorizations?: unknown;
  event?: unknown;
};

type SlackMessageEvent = {
  type?: unknown;
  channel?: unknown;
  channel_type?: unknown;
  user?: unknown;
  text?: unknown;
  ts?: unknown;
  thread_ts?: unknown;
  subtype?: unknown;
};

const stringOrNull = (value: unknown): string | null =>
  typeof value === "string" ? value : null;

export function slackMessageEventOf(
  envelope: SlackEventEnvelope,
  receivedAt: string,
): ExternalServiceMessageEvent | null {
  if (envelope.type !== "event_callback") return null;
  const event = envelope.event as SlackMessageEvent | undefined;
  if (event?.type !== "message") return null;
  const eventId = stringOrNull(envelope.event_id);
  const channelId = stringOrNull(event.channel);
  const ts = stringOrNull(event.ts);
  const authorizations = Array.isArray(envelope.authorizations)
    ? (envelope.authorizations as { user_id?: unknown }[])
    : [];
  const authorizedExternalUserId = stringOrNull(authorizations[0]?.user_id);
  if (
    eventId === null ||
    channelId === null ||
    ts === null ||
    authorizedExternalUserId === null
  ) {
    return null;
  }
  return {
    externalServiceId: "slack",
    eventId,
    receivedAt,
    authorizedExternalUserId,
    channelId,
    isDirectMessage: event.channel_type === "im",
    senderExternalUserId: stringOrNull(event.user),
    text: stringOrNull(event.text) ?? "",
    ts,
    threadTs: stringOrNull(event.thread_ts),
    subtype: stringOrNull(event.subtype),
  };
}

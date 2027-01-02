import { describe, expect, it } from "vitest";
import { slackMessageEventOf } from "./slackEventPayload";

const RECEIVED_AT = "2026-12-30T01:00:00.000Z";
const base = {
  type: "event_callback",
  event_id: "Ev1",
  authorizations: [{ user_id: "UAI" }],
  event: {
    type: "message",
    channel: "C1",
    channel_type: "channel",
    user: "U1",
    text: "<@UAI> 直して",
    ts: "1.1",
    thread_ts: "0.9",
  },
};

describe("slackMessageEventOf", () => {
  it("maps a user-event message onto the domain event", () => {
    expect(slackMessageEventOf(base, RECEIVED_AT)).toEqual({
      externalServiceId: "slack",
      eventId: "Ev1",
      receivedAt: RECEIVED_AT,
      authorizedExternalUserId: "UAI",
      channelId: "C1",
      isDirectMessage: false,
      senderExternalUserId: "U1",
      text: "<@UAI> 直して",
      ts: "1.1",
      threadTs: "0.9",
      subtype: null,
    });
  });

  it.each([
    {
      name: "marks a direct message",
      change: { event: { ...base.event, channel_type: "im" } },
      field: "isDirectMessage",
      value: true,
    },
    {
      name: "keeps a bot message without a sender",
      change: { event: { ...base.event, user: undefined } },
      field: "senderExternalUserId",
      value: null,
    },
    {
      name: "keeps the subtype of an edited message",
      change: { event: { ...base.event, subtype: "message_changed" } },
      field: "subtype",
      value: "message_changed",
    },
  ])("$name", ({ change, field, value }) => {
    const mapped = slackMessageEventOf({ ...base, ...change }, RECEIVED_AT);
    expect(mapped?.[field as "isDirectMessage"]).toBe(value);
  });

  it.each([
    {
      name: "ignores a non-message event",
      envelope: { ...base, event: { type: "reaction_added" } },
    },
    {
      name: "ignores an envelope that is not an event callback",
      envelope: { ...base, type: "app_rate_limited" },
    },
    {
      name: "ignores an event without the authorizing user",
      envelope: { ...base, authorizations: [] },
    },
    {
      name: "ignores an event without an event id",
      envelope: { ...base, event_id: undefined },
    },
  ])("$name", ({ envelope }) => {
    expect(slackMessageEventOf(envelope, RECEIVED_AT)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  type ExternalChatMessageRouteInput,
  externalChatMessageRoute,
} from "./employeeChatMessageRoute";

const base: ExternalChatMessageRouteInput = {
  isDirectMessage: false,
  senderExternalUserId: "U1",
  employeeExternalUserId: "UAI",
  text: "こんにちは",
  threadTs: null,
  subtype: null,
  employeeExternalMessageIds: ["10.0"],
};

describe("externalChatMessageRoute", () => {
  it.each([
    {
      name: "responds to a direct message",
      input: { isDirectMessage: true },
      expected: { kind: "respond" },
    },
    {
      name: "responds to a message naming the employee",
      input: { text: "<@UAI> 直して" },
      expected: { kind: "respond" },
    },
    {
      name: "responds to a reply inside a thread the employee opened",
      input: { threadTs: "10.0" },
      expected: { kind: "respond" },
    },
    {
      name: "ignores a reply in another person's thread",
      input: { threadTs: "11.0" },
      expected: { kind: "ignore", reason: "not_addressed" },
    },
    {
      name: "ignores an unaddressed channel message",
      input: {},
      expected: { kind: "ignore", reason: "not_addressed" },
    },
    {
      name: "ignores the employee's own message even when it names the employee",
      input: { senderExternalUserId: "UAI", text: "<@UAI>" },
      expected: { kind: "ignore", reason: "own_message" },
    },
    {
      name: "ignores a system message even in a direct message",
      input: { isDirectMessage: true, subtype: "channel_join" },
      expected: { kind: "ignore", reason: "system_message" },
    },
  ])("$name", ({ input, expected }) => {
    expect(externalChatMessageRoute({ ...base, ...input })).toEqual(expected);
  });
});

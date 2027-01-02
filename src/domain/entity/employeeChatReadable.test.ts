import { describe, expect, it } from "vitest";
import { employeeChatReadable } from "./employeeChatReadable";

describe("employeeChatReadable", () => {
  it.each([
    {
      name: "the direct chat owner",
      directUserId: "user-1",
      readerUserId: "user-1",
      organizationVisible: false,
      expected: true,
    },
    {
      name: "another member of a direct chat",
      directUserId: "user-1",
      readerUserId: "user-2",
      organizationVisible: true,
      expected: false,
    },
    {
      name: "the Owner of another user's direct chat",
      directUserId: "user-1",
      readerUserId: "owner-1",
      organizationVisible: true,
      expected: false,
    },
    {
      name: "a user who can see the channel organization",
      directUserId: null,
      readerUserId: "user-2",
      organizationVisible: true,
      expected: true,
    },
    {
      name: "a user who cannot see the channel organization",
      directUserId: null,
      readerUserId: "user-2",
      organizationVisible: false,
      expected: false,
    },
  ])(
    "returns $expected for $name",
    ({ directUserId, readerUserId, organizationVisible, expected }) => {
      expect(
        employeeChatReadable({
          chat: { directUserId, organizationId: "org-1" },
          readerUserId,
          organizationVisible: () => organizationVisible,
        }),
      ).toBe(expected);
    },
  );
});

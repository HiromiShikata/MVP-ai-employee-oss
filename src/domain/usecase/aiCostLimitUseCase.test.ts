import { describe, expect, it } from "vitest";

import {
  AI_COST_LIMIT_NOTICE_KIND,
  aiCostLimitReachedNow,
} from "./aiCostLimitUseCase";

type Notice = { id: string; kind: string; body: string; createdAt: string };

function setup(recordedCostYen: number) {
  const notices: Notice[] = [];
  const sent: string[] = [];
  const claimedNoticeMailKinds = new Set<string>();
  let mailAttempts = 0;
  const repository = {
    sumRecordedAiCostYen: async () => recordedCostYen,
    findOperatorNotice: async (kind: string) =>
      notices.find((notice) => notice.kind === kind) ?? null,
    insertOperatorNotice: async (notice: Notice) => {
      notices.push(notice);
    },
    claimOperatorNoticeMail: async (kind: string) => {
      if (claimedNoticeMailKinds.has(kind)) return false;
      claimedNoticeMailKinds.add(kind);
      mailAttempts += 1;
      return true;
    },
    releaseOperatorNoticeMail: async (kind: string) => {
      claimedNoticeMailKinds.delete(kind);
    },
  };
  const deps = {
    repository,
    aiCostLimitYen: 1000,
    operatorEmail: "operator@example.com",
    operatorNoticeMailer: {
      sendOperatorNotice: async (to: string) => {
        sent.push(to);
      },
    },
    now: () => new Date("2027-01-05T00:00:00.000Z"),
    newId: () => "notice-1",
  };
  return { deps, notices, sent, getMailAttempts: () => mailAttempts };
}

describe("aiCostLimitReachedNow", () => {
  it.each([
    { recordedCostYen: 999, expected: false },
    { recordedCostYen: 1000, expected: true },
  ])("returns $expected for recorded cost $recordedCostYen", async (input) => {
    const { deps } = setup(input.recordedCostYen);
    await expect(aiCostLimitReachedNow(deps as never)).resolves.toBe(
      input.expected,
    );
  });

  it("inserts one notice and sends one operator mail across repeated checks", async () => {
    const { deps, notices, sent, getMailAttempts } = setup(1000);

    await aiCostLimitReachedNow(deps as never);
    await aiCostLimitReachedNow(deps as never);

    expect(notices).toHaveLength(1);
    expect(notices[0]?.kind).toBe(AI_COST_LIMIT_NOTICE_KIND);
    expect(sent).toEqual(["operator@example.com"]);
    expect(getMailAttempts()).toBe(1);
  });

  it("allows a later notification after a mail failure releases the claim", async () => {
    const { deps, notices, sent, getMailAttempts } = setup(1000);
    let attempts = 0;
    deps.operatorNoticeMailer.sendOperatorNotice = async (to: string) => {
      attempts += 1;
      if (attempts === 1) throw new Error("mail failed");
      sent.push(to);
    };

    await aiCostLimitReachedNow(deps as never);
    await aiCostLimitReachedNow(deps as never);

    expect(notices).toHaveLength(1);
    expect(sent).toEqual(["operator@example.com"]);
    expect(getMailAttempts()).toBe(2);
  });
});

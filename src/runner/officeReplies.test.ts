import { describe, expect, it } from "vitest";
import {
  parseOfficeDeliverableReply,
  parseOfficeReviewReply,
} from "./officeReplies.ts";

describe("office replies", () => {
  it("parses a deliverable with findings", () => {
    const reply = parseOfficeDeliverableReply(
      JSON.stringify({
        deliverable: "| a | b |",
        findings: [{ subject: "納期", reason: "資料に記載なし" }],
      }),
    );
    expect(reply.deliverable).toBe("| a | b |");
    expect(reply.findings).toEqual([
      { subject: "納期", reason: "資料に記載なし" },
    ]);
  });

  it("rejects a deliverable without text", () => {
    expect(() =>
      parseOfficeDeliverableReply(
        JSON.stringify({ deliverable: " ", findings: [] }),
      ),
    ).toThrow();
  });

  it("parses a passing review", () => {
    expect(
      parseOfficeReviewReply(JSON.stringify({ passed: true, problems: [] })),
    ).toEqual({ passed: true, problems: [] });
  });

  it("rejects a passing review that still lists problems", () => {
    expect(() =>
      parseOfficeReviewReply(
        JSON.stringify({ passed: true, problems: ["数値が違う"] }),
      ),
    ).toThrow();
  });
});

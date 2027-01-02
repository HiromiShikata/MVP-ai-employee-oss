import { describe, expect, it } from "vitest";
import {
  fullwidthPipeTablesToMarkdown,
  officeResultDocumentOf,
  parseOfficeDeliverableReply,
  parseOfficeResultDocument,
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

describe("office result document", () => {
  it("writes the deliverable followed by the items to check by hand", () => {
    expect(
      officeResultDocumentOf({
        deliverable: "| 利用者 | 端末 |\n| --- | --- |\n| 白川 | PC-1 |\n",
        findings: [{ subject: "貸与日", reason: "空欄のまま\n届いた" }],
      }),
    ).toBe(
      "| 利用者 | 端末 |\n| --- | --- |\n| 白川 | PC-1 |\n\n## 人が確かめること\n- 貸与日: 空欄のまま 届いた",
    );
  });

  it("writes none when the deliverable has no items to check", () => {
    expect(officeResultDocumentOf({ deliverable: "本文", findings: [] })).toBe(
      "本文\n\n## 人が確かめること\n- なし",
    );
  });

  it("splits a written document back into its deliverable and findings", () => {
    const body = officeResultDocumentOf({
      deliverable: "本文",
      findings: [{ subject: "a", reason: "b" }],
    });
    expect(parseOfficeResultDocument(body)).toEqual({
      deliverable: "本文",
      findings: "- a: b",
    });
  });

  it("rejects a body without the items-to-check heading", () => {
    expect(() => parseOfficeResultDocument('{"deliverable":"x"}')).toThrow(
      "「人が確かめること」の一覧がありません",
    );
  });
  it("turns full-width bar tables into half-width Markdown tables", () => {
    const text = [
      "日付｜相手先｜資料番号｜税込金額｜支払期限｜科目・税の確認事項",
      "2026-04-03｜青葉文具店｜R-041｜1320｜｜科目・税の判断は未記載",
      "｜青葉工房｜R-043｜880｜｜科目・税の判断は未記載",
    ].join("\n");
    expect(fullwidthPipeTablesToMarkdown(text)).toBe(
      [
        "| 日付 | 相手先 | 資料番号 | 税込金額 | 支払期限 | 科目・税の確認事項 |",
        "| --- | --- | --- | --- | --- | --- |",
        "| 2026-04-03 | 青葉文具店 | R-041 | 1320 |  | 科目・税の判断は未記載 |",
        "|  | 青葉工房 | R-043 | 880 |  | 科目・税の判断は未記載 |",
      ].join("\n"),
    );
  });

  it("keeps text and half-width tables unchanged", () => {
    const text = [
      "見出し",
      "| 日付 | 金額 |",
      "| --- | --- |",
      "| 2026-04-03 | 1320 |",
      "単独の行｜は表にしない",
    ].join("\n");
    expect(fullwidthPipeTablesToMarkdown(text)).toBe(text);
  });
});

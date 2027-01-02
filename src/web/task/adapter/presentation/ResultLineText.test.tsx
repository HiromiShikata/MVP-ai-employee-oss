import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  isTableSeparatorLine,
  isTableSeparatorRow,
  ResultLineText,
  resultLineCellsOf,
  resultLineIsTableHeaderOf,
  resultTableColumnCountOf,
  resultTableTemplateOf,
} from "./ResultLineText";

describe("resultLineCellsOf", () => {
  it.each([
    { text: "| 利用者 | 端末 |", cells: ["利用者", "端末"] },
    { text: "|  a  |b|", cells: ["a", "b"] },
    { text: "plain text", cells: null },
    { text: "|", cells: null },
    { text: "- a | b", cells: null },
  ])("splits $text into cells", ({ text, cells }) => {
    expect(resultLineCellsOf(text)).toEqual(cells);
  });
});

describe("isTableSeparatorRow", () => {
  it.each([
    { cells: ["---", ":---:"], separator: true },
    { cells: ["利用者", "---"], separator: false },
  ])("recognises separator row $cells", ({ cells, separator }) => {
    expect(isTableSeparatorRow(cells)).toBe(separator);
  });
});

describe("ResultLineText", () => {
  it("renders a table row as escaped cells, never as HTML", () => {
    const html = renderToStaticMarkup(
      <ResultLineText text="| <b>太字</b> | 2027-01-01 |" />,
    );
    expect(html).toContain("&lt;b&gt;太字&lt;/b&gt;");
    expect(html).not.toContain("<b>");
  });

  it("renders a separator row as nothing", () => {
    expect(renderToStaticMarkup(<ResultLineText text="| --- | --- |" />)).toBe(
      "",
    );
  });

  it("renders a heading in bold without its marker", () => {
    const html = renderToStaticMarkup(
      <ResultLineText text="## 人が確かめること" />,
    );
    expect(html).toContain("font-bold");
    expect(html).toContain(">人が確かめること<");
  });
});

describe("isTableSeparatorLine", () => {
  it.each([
    { text: "| --- | :---: |", expected: true },
    { text: "| 日付 | 相手先 |", expected: false },
    { text: "人が確かめること", expected: false },
    { text: "", expected: false },
  ])("returns $expected for $text", ({ text, expected }) => {
    expect(isTableSeparatorLine(text)).toBe(expected);
  });
});

describe("resultTableColumnCountOf", () => {
  it("counts the widest data row and ignores the separator", () => {
    expect(
      resultTableColumnCountOf([
        "| 日付 | 相手先 | 税込金額 |",
        "| --- | --- | --- |",
        "| 2026-04-03 | 青葉文具店 |",
        "人が確かめること",
      ]),
    ).toBe(3);
  });
});

describe("ResultLineText table layout", () => {
  const templateOf = (markup: string) =>
    /grid-template-columns:([^;"]+)/.exec(markup)?.[1];

  it.each([
    {
      name: "a row with long text and an empty cell",
      text: "| 2026-04-03 | 青葉文具店株式会社 本店 |  | 1,320 |",
    },
    { name: "a short row", text: "| 日付 | 相手先 | 税込 | 備考 |" },
  ])("uses the table-wide template for $name", ({ text }) => {
    const markup = renderToStaticMarkup(
      <ResultLineText text={text} columnCount={4} />,
    );
    expect(templateOf(markup)).toBe(resultTableTemplateOf(4));
  });

  it("keeps the table template when a row has fewer cells than the table", () => {
    const markup = renderToStaticMarkup(
      <ResultLineText text="| 日付 | 相手先 |" columnCount={4} />,
    );
    expect(templateOf(markup)).toBe("repeat(4, minmax(6rem, 1fr))");
  });

  it("renders a header row in bold", () => {
    const markup = renderToStaticMarkup(
      <ResultLineText text="| 日付 | 相手先 |" header />,
    );
    expect(markup).toContain("font-bold");
  });

  it("marks only the row above a separator as a header", () => {
    expect([
      resultLineIsTableHeaderOf(["| 日付 | 相手先 |", "| --- | --- |"], 0),
      resultLineIsTableHeaderOf(["| 日付 | 相手先 |", "| 2026 | 青葉 |"], 0),
      resultLineIsTableHeaderOf(["| 日付 | 相手先 |", "| --- | --- |"], 1),
    ]).toEqual([true, false, false]);
  });
});

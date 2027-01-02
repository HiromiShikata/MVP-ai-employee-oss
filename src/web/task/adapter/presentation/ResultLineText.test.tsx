import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  isTableSeparatorLine,
  isTableSeparatorRow,
  ResultLineText,
  resultLineCellsOf,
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

describe("ResultLineText table layout", () => {
  it("scrolls the table inside its own box with a minimum column width", () => {
    const markup = renderToStaticMarkup(
      <ResultLineText text="| 日付 | 相手先 |" />,
    );
    expect(markup).toContain("overflow-x-auto");
    expect(markup).toContain("minmax(6rem, 1fr)");
  });
});

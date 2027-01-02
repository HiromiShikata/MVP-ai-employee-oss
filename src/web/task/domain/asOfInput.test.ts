import { describe, expect, it } from "vitest";

import {
  formatDateTimeLocalAsJapanese,
  parseJapaneseDateTime,
} from "./asOfInput";

describe("formatDateTimeLocalAsJapanese", () => {
  it.each([
    ["2027-01-02T09:30", "2027/01/02 09:30"],
    ["2027-12-31T23:59", "2027/12/31 23:59"],
    ["", ""],
  ])("formats %s as %s", (value, expected) => {
    expect(formatDateTimeLocalAsJapanese(value)).toBe(expected);
  });
});

describe("parseJapaneseDateTime", () => {
  it.each([
    ["2027/01/02 09:30", { kind: "set", value: "2027-01-02T09:30" }],
    ["2027/1/2 9:05", { kind: "set", value: "2027-01-02T09:05" }],
    ["   ", { kind: "cleared" }],
    ["2027-01-02 09:30", { kind: "invalid" }],
    ["2027/02/30 09:30", { kind: "invalid" }],
    ["2027/01/02 25:00", { kind: "invalid" }],
    ["abc", { kind: "invalid" }],
  ] as const)("parses %s", (text, expected) => {
    expect(parseJapaneseDateTime(text)).toEqual(expected);
  });

  it.each(["2027-01-02T09:30", "2027-12-31T23:59"])(
    "round trips %s",
    (value) => {
      expect(
        parseJapaneseDateTime(formatDateTimeLocalAsJapanese(value)),
      ).toEqual({ kind: "set", value });
    },
  );
});

import { describe, expect, it } from "vitest";
import { formatTokyoDateTime } from "./formatTokyoDateTime";

describe("formatTokyoDateTime", () => {
  it.each([
    ["2026-12-31T15:00:00.000Z", "2027/01/01 00:00"],
    ["2026-01-02T00:05:00.000Z", "2026/01/02 09:05"],
    ["2027-09-08T14:07:59.999Z", "2027/09/08 23:07"],
  ])("formats %s as %s in Tokyo", (iso, expected) => {
    expect(formatTokyoDateTime(iso)).toBe(expected);
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { formatYen, YEN_FORMAT_VERSION } from "./index";

describe("yen-format 1.1.0", () => {
  it("is version 1.1.0", () => {
    expect(YEN_FORMAT_VERSION).toBe("1.1.0");
  });

  it.each([
    { amount: 0, expected: "0円" },
    { amount: 999, expected: "999円" },
    { amount: 1234, expected: "1,234円" },
    { amount: 1234567, expected: "1,234,567円" },
    { amount: -1234, expected: "-1,234円" },
  ])("formats $amount as $expected", ({ amount, expected }) => {
    expect(formatYen(amount)).toBe(expected);
  });

  it("lists the 1.1.0 change in the changelog", () => {
    const changelog = readFileSync(
      new URL("./CHANGELOG.md", import.meta.url),
      "utf8",
    );
    expect(changelog).toMatch(/^## 1\.1\.0$/m);
    expect(changelog).toContain("桁区切り");
  });
});

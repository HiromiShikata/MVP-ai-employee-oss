import { describe, expect, it } from "vitest";

import { OFFICE_REVIEWER } from "../../../../occupationCatalog/officeTaskPipeline";
import { reviewerDisplayNameOf } from "./reviewerDisplayName";

describe("reviewerDisplayNameOf", () => {
  it.each([
    { reviewer: OFFICE_REVIEWER, expected: "資料との照合" },
    { reviewer: "検査担当", expected: "検査担当" },
  ])("shows $reviewer as $expected", ({ reviewer, expected }) => {
    expect(reviewerDisplayNameOf(reviewer)).toBe(expected);
  });
});

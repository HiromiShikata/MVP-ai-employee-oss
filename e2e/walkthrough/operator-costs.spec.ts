import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  goToPage,
  logIn,
  shoot,
  superAdmin,
  viewportFor,
  widths,
} from "./walkthrough";

for (const width of widths) {
  test(`operator costs at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, superAdmin);
    await goToPage(page, "費用");
    await expect(
      page.getByRole("heading", { name: "費用", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("星川工房株式会社 ・ オープン系エンジニア"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "月給を直す" }).first(),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "operator-costs", "list", width);
  });
}

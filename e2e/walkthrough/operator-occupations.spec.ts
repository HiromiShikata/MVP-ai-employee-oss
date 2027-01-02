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
  test(`operator occupations at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, superAdmin);
    await goToPage(page, "役割と月給");
    await expect(
      page.getByRole("heading", { name: "役割と月給" }),
    ).toBeVisible();
    await expect(page.getByText("オープン系エンジニア").first()).toBeVisible();
    await expect(page.getByText("カスタマーサポート").first()).toBeVisible();
    await expect(page.getByText("140000円").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "operator-occupations", "list", width);
  });
}

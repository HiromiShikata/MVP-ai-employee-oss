import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  followLink,
  goToPage,
  logIn,
  shoot,
  superAdmin,
  viewportFor,
  widths,
} from "./walkthrough";

for (const width of widths) {
  test(`operator tenants at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, superAdmin);
    await goToPage(page, "会社");
    await expect(
      page.getByRole("heading", { name: "会社", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("星川工房株式会社").first()).toBeVisible();
    await expect(page.getByText("利用中").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "operator-tenants", "list", width);

    await followLink(page, "会社を登録");
    await expect(
      page.getByRole("heading", { name: "会社の登録" }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "operator-tenants", "new", width);
  });
}

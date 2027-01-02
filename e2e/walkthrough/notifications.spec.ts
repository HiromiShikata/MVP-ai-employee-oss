import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  goToNotifications,
  logIn,
  owner,
  shoot,
  viewportFor,
  widths,
} from "./walkthrough";

for (const width of widths) {
  test(`notifications at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, owner);
    await goToNotifications(page);
    await expect(
      page.getByRole("heading", { name: "通知", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("通知はありません")).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "notifications", "list", width);
  });
}

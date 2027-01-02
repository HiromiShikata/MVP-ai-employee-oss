import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  goToPage,
  logIn,
  owner,
  shoot,
  viewportFor,
  widths,
} from "./walkthrough";

for (const width of widths) {
  test(`consultation at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, owner);
    await goToPage(page, "相談");
    await expect(
      page.getByRole("heading", { name: "相談", exact: true }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "consultation", "inbox", width);

    await page.locator('a[href="/consultations/seed-consult-1"]').click();
    await expect(
      page.getByRole("heading", { name: "お客様への相談" }),
    ).toBeVisible();
    await expect(page.getByText("回答待ち")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "表示の確認だけにする を選ぶ" }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "consultation", "open", width);

    await page
      .getByRole("button", { name: "表示の確認だけにする を選ぶ" })
      .click();
    await expect(page.getByText("回答済み").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "consultation", "answered", width);
  });
}

import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  goToUserMenuPage,
  logIn,
  owner,
  shoot,
  viewportFor,
  widths,
} from "./walkthrough";

for (const width of widths) {
  test(`profile at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, owner);
    await goToUserMenuPage(page, "プロフィール");
    await expect(
      page.getByRole("heading", { name: "プロフィール" }),
    ).toBeVisible();
    await expect(page.getByLabel("氏名")).toHaveValue("高橋健一");
    await expect(
      page.getByRole("heading", { name: "パスワードの変更" }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "profile", "form", width);

    const name = `高橋 健一 ${width}`;
    await page.getByLabel("氏名").fill(name);
    await page.getByRole("button", { name: "保存" }).click();
    await page.reload();
    await expect(page.getByLabel("氏名")).toHaveValue(name);
    await expectNoHorizontalOverflow(page);
    await shoot(page, "profile", "saved", width);
  });
}

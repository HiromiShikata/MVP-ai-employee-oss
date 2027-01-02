import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  followLink,
  goToPage,
  logIn,
  owner,
  shoot,
  viewportFor,
  widths,
} from "./walkthrough";

for (const width of widths) {
  test(`task detail at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, owner);

    await goToPage(page, "仕事");
    await followLink(page, "一覧の並び順が逆になる不具合を直す");
    await expect(
      page.getByRole("heading", { name: "一覧の並び順が逆になる不具合を直す" }),
    ).toBeVisible();
    await expect(page.getByText("仕事の内容")).toBeVisible();
    await expect(page.getByText("仕事中").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "task-detail", "working", width);

    await goToPage(page, "仕事");
    await followLink(page, "パスワードの再設定の問い合わせに返信する");
    await expect(
      page.getByRole("heading", {
        name: "パスワードの再設定の問い合わせに返信する",
      }),
    ).toBeVisible();
    await expect(page.getByText("成果").first()).toBeVisible();
    await expect(page.getByText("版1").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "task-detail", "delivered", width);
  });
}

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
  test(`chat at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, owner);
    await goToPage(page, "会話");
    await expect(
      page.getByRole("heading", { name: "会話", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "会話一覧" }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "chat", "list", width);

    await page
      .getByRole("list", { name: "会話一覧" })
      .getByRole("link")
      .first()
      .click();
    await expect(
      page.getByText("星川工房株式会社の仕事を確認しました").first(),
    ).toBeVisible();
    await expect(page.getByRole("textbox", { name: "発言" })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "chat", "thread", width);
  });
}

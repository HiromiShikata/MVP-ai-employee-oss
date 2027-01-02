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
  test(`organizations at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, owner);
    await goToPage(page, "部署");
    await expect(
      page.getByRole("heading", { name: "部署", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("開発部").first()).toBeVisible();
    await expect(page.getByText("サポート部").first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: "開発部 を編集" }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "organizations", "list", width);
  });
}

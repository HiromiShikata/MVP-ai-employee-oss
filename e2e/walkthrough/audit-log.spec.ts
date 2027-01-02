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
  test(`audit log at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, owner);

    await goToPage(page, "仕事");
    await page.getByRole("button", { name: "頼む" }).first().click();
    const title = `操作の記録を確かめる ${width}`;
    await page.getByLabel("題名").fill(title);
    await page.getByLabel("内容").fill("操作の記録に出ることを確かめます。");
    await page.getByRole("button", { name: "頼む", exact: true }).click();
    await expect(page.getByText(title).first()).toBeVisible();

    await goToPage(page, "操作の記録");
    await expect(
      page.getByRole("heading", { name: "操作の記録" }),
    ).toBeVisible();
    await expect(page.getByText("高橋健一").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "audit-log", "list", width);
  });
}

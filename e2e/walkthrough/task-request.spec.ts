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
  test(`task request at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, owner);
    await goToPage(page, "仕事");
    await expect(
      page.getByRole("heading", { name: "仕事", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "頼む" }).first().click();
    await expect(
      page.getByRole("heading", { name: "仕事を頼む" }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "task-request", "form", width);

    const title = `棚卸しの数を確かめる ${width}`;
    await page.getByLabel("題名").fill(title);
    await page
      .getByLabel("内容")
      .fill("先月の棚卸しの数を、表と見比べて確かめてください。");
    await page.getByRole("button", { name: "頼む", exact: true }).click();

    await expect(page.getByText(title).first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "task-request", "requested", width);
  });
}

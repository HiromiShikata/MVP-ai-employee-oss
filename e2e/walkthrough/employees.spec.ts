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
  test(`employees at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, owner);
    await goToPage(page, "社員");
    await expect(
      page.getByRole("heading", { name: "社員", exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "AI社員 1" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "AI社員 2" })).toBeVisible();
    await expect(page.getByText("オープン系エンジニア").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "employees", "list", width);

    await followLink(page, "AI社員 1");
    await expect(page.getByRole("heading", { name: "AI社員 1" })).toBeVisible();
    await expect(page.getByText("仕事中").first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: "仕事を頼む" }),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "employees", "detail", width);
  });
}

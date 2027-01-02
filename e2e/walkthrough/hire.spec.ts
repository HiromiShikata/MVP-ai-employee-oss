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
  test(`hire an AI employee at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, owner);
    await goToPage(page, "社員");
    const before = await page.getByRole("heading", { level: 2 }).count();

    await followLink(page, "採用");
    await expect(
      page.getByRole("heading", { name: "24時間働くAI社員を、月給で採用" }),
    ).toBeVisible();
    await expect(page.getByText("月給").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "hire", "occupations", width);

    await page.getByRole("button", { name: "採用する" }).first().click();
    await page.getByLabel("人数").fill("1");
    await page.getByLabel("受ける部署").selectOption({ label: "開発部" });
    await shoot(page, "hire", "form", width);
    await page.getByRole("button", { name: /で決定$/ }).click();

    await expect(page).toHaveURL(/\/employees$/);
    await expect(page.getByRole("heading", { level: 2 })).toHaveCount(
      before + 1,
    );
    await expectNoHorizontalOverflow(page);
    await shoot(page, "hire", "hired", width);
  });
}

import { expect, test } from "@playwright/test";
import { logIn, owner, shoot, viewportFor, widths } from "./walkthrough";

for (const width of widths) {
  test(`login at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "ログイン" })).toBeVisible();
    await shoot(page, "login", "form", width);
    await logIn(page, owner);
    await expect(page.getByRole("heading", { name: "ログイン" })).toBeHidden();
    await shoot(page, "login", "signed-in", width);
  });
}

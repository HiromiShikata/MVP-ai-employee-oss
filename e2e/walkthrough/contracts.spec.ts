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
  test(`contracts at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, owner);
    await goToPage(page, "契約");
    await expect(
      page.getByRole("heading", { name: "契約と請求" }),
    ).toBeVisible();
    await expect(page.getByText(/契約中の月給の合計/)).toBeVisible();
    await expect(page.getByText("230,000円").first()).toBeVisible();
    await expect(page.getByText("契約中").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "contracts", "list", width);
  });
}

import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  goToPage,
  logIn,
  shoot,
  superAdmin,
  viewportFor,
  widths,
} from "./walkthrough";

for (const width of widths) {
  test(`operator consultations at ${width}px`, async ({ page }) => {
    await page.setViewportSize(viewportFor(width));
    await logIn(page, superAdmin);
    await goToPage(page, "相談");
    await expect(
      page.getByRole("heading", { name: "社員からの相談" }),
    ).toBeVisible();
    await expect(page.getByText("相談はありません")).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await shoot(page, "operator-consultations", "list", width);
  });
}

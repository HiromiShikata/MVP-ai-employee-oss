import { mkdirSync } from "node:fs";

import { expect, type Page } from "@playwright/test";

export const widths = [1280, 390] as const;
export type Width = (typeof widths)[number];

export const outputDir =
  process.env.WALKTHROUGH_OUTPUT_DIR ?? "walkthrough-output";

export const owner = {
  email: process.env.SEED_OWNER_EMAIL ?? "",
  password: process.env.SEED_PASSWORD ?? "",
};

export const superAdmin = {
  email: process.env.SEED_SUPER_ADMIN_EMAIL ?? "",
  password: process.env.SEED_PASSWORD ?? "",
};

export const viewportFor = (width: Width) => ({
  width,
  height: width === 1280 ? 800 : 844,
});

// Full-page PNG named {use case}-{screen}-{width}.png.
export const shoot = async (
  page: Page,
  useCase: string,
  screen: string,
  width: Width,
): Promise<void> => {
  mkdirSync(`${outputDir}/screens`, { recursive: true });
  await page.screenshot({
    path: `${outputDir}/screens/${useCase}-${screen}-${width}.png`,
    fullPage: true,
  });
};

export const logIn = async (
  page: Page,
  account: { email: string; password: string },
): Promise<void> => {
  await page.goto("/login");
  await page.getByLabel(/メールアドレス/).fill(account.email);
  await page.getByLabel(/パスワード/).fill(account.password);
  await page.getByRole("button", { name: /ログイン/ }).click();
  await expect(page).not.toHaveURL(/\/login$/);
};

export const expectNoHorizontalOverflow = async (page: Page): Promise<void> => {
  const widths = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(widths.scrollWidth).toBe(widths.clientWidth);
};

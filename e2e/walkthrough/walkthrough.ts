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
  await page.goto("/");
  await page.getByLabel(/メールアドレス/).fill(account.email);
  await page.getByLabel(/パスワード/).fill(account.password);
  await page.getByRole("button", { name: /ログイン/ }).click();
  await expect(page).not.toHaveURL(/\/login$/);
};

const smallViewportWidth = 768;

export const goToPage = async (page: Page, label: string): Promise<void> => {
  const viewport = page.viewportSize();
  if (viewport && viewport.width < smallViewportWidth) {
    await page.getByRole("button", { name: "メニュー", exact: true }).click();
  }
  await page
    .getByRole("link", { name: new RegExp(`^${label}( \\d+)?$`) })
    .first()
    .click();
};

export const goToUserMenuPage = async (
  page: Page,
  label: string,
): Promise<void> => {
  await page
    .getByRole("button", { name: "ユーザーメニュー", exact: true })
    .click();
  await page.getByRole("link", { name: label, exact: true }).click();
};

export const goToNotifications = async (page: Page): Promise<void> => {
  await page.getByRole("button", { name: /^通知 未読/ }).click();
  await page.getByRole("link", { name: "すべての通知", exact: true }).click();
};

export const followLink = async (
  page: Page,
  name: string | RegExp,
): Promise<void> => {
  await page.getByRole("link", { name }).first().click();
};

export const expectNoHorizontalOverflow = async (page: Page): Promise<void> => {
  const widths = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(widths.scrollWidth).toBe(widths.clientWidth);
};

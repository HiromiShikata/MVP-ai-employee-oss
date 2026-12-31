import { expect, test } from "@playwright/test";

const screens = [
  {
    name: "操作の記録",
    storyId: "pages-auditlogpage--default",
  },
  { name: "ユーザーの一覧", storyId: "userlist--default" },
  { name: "運営の会社", storyId: "tenantlist--with-benefit" },
  { name: "運営の相談", storyId: "operator-consultation--default" },
  { name: "運営の役割", storyId: "operator-occupation--default" },
  { name: "運営の費用", storyId: "operator-cost--default" },
] as const;

const appLayoutStories = [
  "applayout--default",
  "applayout--navigation",
  "applayout--notifications",
  "applayout--usermenu",
] as const;

const viewports = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
] as const;

for (const screen of screens) {
  for (const viewport of viewports) {
    test(`${screen.name} has no horizontal overflow at ${viewport.width}px`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto(`/iframe.html?id=${screen.storyId}&viewMode=story`);
      await page.waitForSelector("#storybook-root > *");
      const widths = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(widths.scrollWidth).toBe(widths.clientWidth);
    });
  }
}

test("FormField keeps its input within the viewport at smartphone width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/iframe.html?id=formfield--default&viewMode=story");
  await page.waitForSelector('input[name="name"]');
  const input = page.locator('input[name="name"]');
  const dimensions = await input.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
});

test("FileField aligns the button and status text at desktop width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/iframe.html?id=filefield--default&viewMode=story");
  await page.waitForSelector("#storybook-root > *");
  const fileButton = page.getByRole("button", { name: "ファイルを選択" });
  const fileStatus = page.getByText("選択されていません");
  const centers = await Promise.all(
    [fileButton, fileStatus].map(async (element) => {
      const box = await element.boundingBox();
      if (box === null) {
        throw new Error("Expected element bounding box");
      }
      return box.y + box.height / 2;
    }),
  );

  const [fileButtonCenter, fileStatusCenter] = centers;
  if (fileButtonCenter === undefined || fileStatusCenter === undefined) {
    throw new Error("Expected both element centers");
  }
  expect(Math.abs(fileButtonCenter - fileStatusCenter)).toBeLessThanOrEqual(1);
});

test("AppLayout keeps the left menu in the viewport while scrolling a long page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/iframe.html?id=applayout--default&viewMode=story");
  await page.waitForSelector("#storybook-root > *");
  await page.locator("main").evaluate((main) => {
    const longContent = document.createElement("div");
    longContent.style.height = "2000px";
    main.append(longContent);
  });

  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  const menuBox = await page.locator("aside").boundingBox();
  if (menuBox === null) {
    throw new Error("Expected the desktop left menu to be visible");
  }
  expect(menuBox.x).toBeGreaterThanOrEqual(0);
  expect(menuBox.y).toBeGreaterThanOrEqual(0);
  expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(800);
});

for (const storyId of appLayoutStories) {
  test(`AppLayout header fits at smartphone width (${storyId})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/iframe.html?id=${storyId}&viewMode=story`);
    await page.waitForSelector("#storybook-root > *");

    for (const name of ["星川工房株式会社", "AI社員"]) {
      const element = page.getByText(name, { exact: true });
      await expect(element).toBeVisible();
      const dimensions = await element.evaluate((node) => ({
        scrollWidth: node.scrollWidth,
        clientWidth: node.clientWidth,
      }));
      expect(dimensions.scrollWidth).toBeLessThanOrEqual(
        dimensions.clientWidth,
      );
    }

    const widths = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(widths.scrollWidth).toBeLessThanOrEqual(widths.clientWidth);
  });
}

test("primary button uses the design token color", async ({ page }) => {
  await page.goto("/iframe.html?id=ui-button--default&viewMode=story");
  const primaryButton = page.getByRole("button");
  await expect(primaryButton).toBeVisible();
  await expect
    .poll(() =>
      primaryButton.evaluate(
        (element) => getComputedStyle(element).backgroundColor,
      ),
    )
    .toBe("rgb(47, 94, 158)");
});

test("ChatDrawer keeps the composer in the smartphone viewport while messages scroll", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/iframe.html?id=chat-chatdrawer--default&viewMode=story");
  await page.waitForSelector('aside[aria-label="会話"]');

  const drawer = page.locator('aside[aria-label="会話"]');
  const input = page.getByPlaceholder("発言");
  const send = page.getByRole("button", { name: "送る" });
  const messages = page.locator('ol[aria-label="発言"]');

  await expect(input).toBeVisible();
  await expect(send).toBeVisible();

  const [drawerBox, inputBox, sendBox] = await Promise.all([
    drawer.boundingBox(),
    input.boundingBox(),
    send.boundingBox(),
  ]);
  if (drawerBox === null || inputBox === null || sendBox === null) {
    throw new Error("Expected the drawer and composer controls to be visible");
  }

  for (const box of [inputBox, sendBox]) {
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.y + box.height).toBeLessThanOrEqual(844);
  }
  expect(drawerBox.y + drawerBox.height).toBe(844);

  const drawerScroll = await drawer.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }));
  expect(drawerScroll.scrollHeight).toBeLessThanOrEqual(
    drawerScroll.clientHeight,
  );

  const messageScroll = await messages.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
    overflowY: getComputedStyle(element).overflowY,
  }));
  expect(messageScroll.scrollHeight).toBeGreaterThan(
    messageScroll.clientHeight,
  );
  expect(["auto", "scroll"]).toContain(messageScroll.overflowY);
});

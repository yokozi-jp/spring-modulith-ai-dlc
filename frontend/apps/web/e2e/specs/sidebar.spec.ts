import type { Locator, Page } from "@playwright/test";

import { expect, test } from "../support/fixtures";
import { homeHeading } from "../support/shared-screens";

const widthOf = async (locator: Locator): Promise<number | undefined> => {
  const box = await locator.boundingBox();
  return box?.width;
};

// chromium project の Desktop Chrome の幅で、開閉ボタンでサイドバーを閉じる。
const prepareIconStrip = async (page: Page): Promise<Locator> => {
  await page.goto("/");
  await expect(homeHeading(page)).toBeVisible();
  await page.getByRole("button", { name: "メニューを開閉する" }).click();
  return page.getByRole("complementary", { name: "メニュー" });
};

test("サイドバーを閉じると幅 48px のアイコンの帯になり、メニューのリンクへキーボードで届き、項目名のツールチップを出し、axe の違反がない", async ({
  page,
  expectNoA11yViolations,
}) => {
  const sidebar = await prepareIconStrip(page);
  const membersLink = sidebar.getByRole("link", { name: "メンバー管理" });

  await expect.poll(() => widthOf(sidebar)).toBe(48);
  await expect(membersLink).toBeVisible();

  // 開閉ボタンから戻ると、利用者のメニューのボタン、メニューのリンクの順に届く。
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");

  await expect(membersLink).toBeFocused();
  // 帯の中にはリンクの項目名だけがあり、ツールチップは帯の外に同じ文字を出す。
  await expect(sidebar.getByText("メンバー管理", { exact: true })).toHaveCount(1);
  await expect(page.getByText("メンバー管理", { exact: true })).toHaveCount(2);
  await expectNoA11yViolations("サイドバーのアイコンの帯");
});

test("アイコンの帯で縁を押すと、サイドバーを開き直す", async ({ page }) => {
  const sidebar = await prepareIconStrip(page);
  await expect.poll(() => widthOf(sidebar)).toBe(48);

  await page.getByRole("button", { name: "メニューの幅を切り替える" }).click();

  await expect.poll(() => widthOf(sidebar)).toBe(256);
});

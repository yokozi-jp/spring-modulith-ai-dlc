import type { Page } from "@playwright/test";

import { expect, test } from "../support/fixtures";
import { appearanceOf, homeHeading } from "../support/shared-screens";

const openHome = async (page: Page): Promise<Awaited<ReturnType<typeof appearanceOf>>> => {
  await page.goto("/");
  await expect(homeHeading(page)).toBeVisible();
  return appearanceOf(page);
};

// OS の設定は Playwright の既定の colorScheme（light）のままにする。
test("ヘッダーの切替でダークを選ぶと、OS がライトのままでも、開き直した後もダークを保つ", async ({
  page,
}) => {
  const light = await openHome(page);

  await page.getByRole("button", { name: "ダークモードに切り替える" }).click();
  const dark = await appearanceOf(page);
  const reopened = await openHome(page);

  expect(light.scheme).toBe("light");
  expect(dark.scheme).toBe("dark");
  expect(dark.background).not.toBe(light.background);
  expect(reopened).toStrictEqual(dark);
});

import { expect, test } from "../support/fixtures";
import { homeHeading } from "../support/shared-screens";

test("認証済みのトップページで見出しを確かめ、カウントを増やせる", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("デモアプリケーション");
  // oxlint-disable-next-line playwright/no-raw-locators -- html の lang は role で取れないため、規約の例外として locator で取る。
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(homeHeading(page)).toBeVisible();

  await page.getByRole("button", { name: "カウント：0" }).click();
  await expect(page.getByRole("button", { name: "カウント：1" })).toBeVisible();
});

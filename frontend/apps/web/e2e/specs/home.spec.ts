import { expect, test } from "../support/fixtures";
import { homeHeading } from "../support/shared-screens";

test("認証済みのトップページで見出しとドキュメントへのリンクを確かめる", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("デモアプリケーション");
  // oxlint-disable-next-line playwright/no-raw-locators -- html の lang は role で取れないため、規約の例外として locator で取る。
  await expect(page.locator("html")).toHaveAttribute("lang", "ja");
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(homeHeading(page)).toBeVisible();
  await expect(page.getByRole("link", { name: "ドキュメントはこちら" })).toHaveAttribute(
    "href",
    "https://github.com/yokozi-jp/spring-modulith-ai-dlc/blob/main/docs/index.md",
  );
});

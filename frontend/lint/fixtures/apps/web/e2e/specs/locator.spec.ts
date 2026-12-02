import { expect, test } from "../support/fixtures";

test("テストの ID と CSS と固定時間の待ちを使う", async ({ page }) => {
  await page.goto("/");
  await page.waitForTimeout(1000);
  await page.getByTestId("submit").click();
  await page.locator("#submit").click();
  await expect(page.getByRole("heading", { name: "注文" })).toBeVisible();
});

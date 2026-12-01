import { expect, test } from "./fixtures";

test("role と名前で探し、web-first assertion で待つ", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page.getByRole("heading", { name: "注文" })).toBeVisible();
});

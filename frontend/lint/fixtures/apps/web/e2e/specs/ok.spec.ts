import { expect, test } from "../support/fixtures";
import type { OrderPage } from "../page-objects/order-page";

test("role と名前で探し、web-first assertion で待つ", async ({ page }) => {
  const heading: OrderPage["heading"] = page.getByRole("heading", { name: "注文" });
  await page.goto("/");
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(heading).toBeVisible();
});

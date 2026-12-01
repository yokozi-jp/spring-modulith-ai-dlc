import { expect, test } from "./fixtures";

import { OrderPage } from "./order-page";

test("ページオブジェクトを spec で作る", async ({ page }) => {
  const orderPage = new OrderPage(page);
  await page.goto("/orders");
  await expect(orderPage.heading).toBeVisible();
});

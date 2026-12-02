import { expect, test } from "../support/fixtures";
import { OrderPage } from "../page-objects/order-page";

test("ページオブジェクトを値として import して作る", async ({ page }) => {
  const orderPage = new OrderPage(page);
  await page.goto("/orders");
  await expect(orderPage.heading).toBeVisible();
});

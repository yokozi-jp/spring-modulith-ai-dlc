import { expect, test } from "./fixtures";
import { OrderPage } from "./order-page";

test("ページオブジェクトを値として import して作る", async ({ page }) => {
  const orderPage = new OrderPage(page);
  await page.goto("/orders");
  await expect(orderPage.heading).toBeVisible();
});

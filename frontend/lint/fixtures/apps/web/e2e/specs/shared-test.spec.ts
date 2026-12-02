import { expect, test } from "@playwright/test";

test("spec で @playwright/test の test を受け取る", async ({ page }) => {
  await page.goto("/orders");
  await expect(page.getByRole("heading", { name: "注文" })).toBeVisible();
});

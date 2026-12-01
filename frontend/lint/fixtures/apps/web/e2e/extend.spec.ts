import { expect, test as base } from "@playwright/test";

const test = base.extend<{ value: number }>({
  value: async ({ page }, provide) => {
    await provide(page.viewportSize()?.width ?? 1);
  },
});

test("spec で test を広げる", async ({ page, value }) => {
  await page.goto(`/orders/${value}`);
  await expect(page.getByRole("heading", { name: "注文" })).toBeVisible();
});

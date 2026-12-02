import { test as base } from "@playwright/test";

export const test = base.extend<{ value: number }>({
  value: async ({ page }, provide) => {
    await provide(page.viewportSize()?.width ?? 1);
  },
});

import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { test } from "../support/fixtures";

export class OrderPage {
  private readonly page: Page;

  public constructor(page: Page) {
    this.page = page;
  }

  public get heading(): Locator {
    return this.page.getByRole("heading", { name: "注文" });
  }

  public async expectOpened(): Promise<void> {
    await test.step("開いたことを確かめる", async () => {
      await expect(this.heading).toBeVisible();
    });
  }
}

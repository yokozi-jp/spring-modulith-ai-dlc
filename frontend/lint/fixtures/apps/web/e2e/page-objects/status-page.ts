import type { Page } from "@playwright/test";

import type { OrderStatus } from "../support/order-status";

export class StatusPage {
  private readonly page: Page;

  public constructor(page: Page) {
    this.page = page;
  }

  public status(): OrderStatus {
    return this.page.url() === "" ? "DRAFT" : "DRAFT";
  }
}

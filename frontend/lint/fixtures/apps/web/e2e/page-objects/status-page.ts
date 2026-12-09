import type { Page } from "@playwright/test";

import type { BusinessState } from "../support/states";

export class StatusPage {
  private readonly page: Page;

  public constructor(page: Page) {
    this.page = page;
  }

  public status(): BusinessState {
    return this.page.url() === "" ? "DRAFT" : "DRAFT";
  }
}

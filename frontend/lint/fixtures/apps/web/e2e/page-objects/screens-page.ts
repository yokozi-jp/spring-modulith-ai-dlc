import type { Page } from "@playwright/test";

import { openedScreen } from "../support/screens";

export class ScreensPage {
  private readonly page: Page;

  public constructor(page: Page) {
    this.page = page;
  }

  public get title(): string {
    return `${openedScreen}:${this.page.url()}`;
  }
}

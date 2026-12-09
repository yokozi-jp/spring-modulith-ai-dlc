import type { Locator, Page } from "@playwright/test";

// テナントを選ぶ画面（/tenants）。画面の操作と要素を持ち、何を確かめるかは spec が持つ。
export class TenantsPage {
  private readonly page: Page;

  public constructor(page: Page) {
    this.page = page;
  }

  public get heading(): Locator {
    return this.page.getByRole("heading", { level: 1, name: "テナントを選んでください" });
  }

  public tenantButton(name: string): Locator {
    return this.page.getByRole("button", { name });
  }

  public async goto(): Promise<void> {
    await this.page.goto("/tenants");
  }
}

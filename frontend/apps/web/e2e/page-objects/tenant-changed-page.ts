import type { Locator, Page } from "@playwright/test";

// 別のタブでテナントが切り替わった後に、古い画面が移る画面（/tenant-changed）。画面の操作と要素を持ち、何を確かめるかは spec が持つ。
export class TenantChangedPage {
  private readonly page: Page;

  public constructor(page: Page) {
    this.page = page;
  }

  public get heading(): Locator {
    return this.page.getByRole("heading", {
      level: 1,
      name: "別のタブでテナントが切り替わりました",
    });
  }

  public get reopenTopLink(): Locator {
    return this.page.getByRole("link", { name: "トップページを開き直す" });
  }

  public async goto(): Promise<void> {
    await this.page.goto("/tenant-changed");
  }
}

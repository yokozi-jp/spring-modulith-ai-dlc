import type { Locator, Page } from "@playwright/test";

// テナントの下のトップページ（/）と、そのアプリシェルのサイドバー。画面の操作と要素を持ち、何を確かめるかは spec が持つ。
export class HomePage {
  private readonly page: Page;

  public constructor(page: Page) {
    this.page = page;
  }

  public get membersLink(): Locator {
    return this.page.getByRole("link", { name: "メンバー管理" });
  }

  // サイドバーの上部のテナントの欄。切り替え先のテナントがあるときは、押すと切り替えのメニューを開くボタンになる。
  public tenantMenuButton(tenantName: string): Locator {
    return this.page.getByRole("button", { name: tenantName });
  }

  public tenantMenuItem(tenantName: string): Locator {
    return this.page.getByRole("menuitem", { name: tenantName });
  }

  public async goto(): Promise<void> {
    await this.page.goto("/");
  }

  // 同じ browser context の新しいタブでトップページを開く。タブ同士はセッションを共有する。
  public async openInNewTab(): Promise<HomePage> {
    const home = new HomePage(await this.page.context().newPage());
    await home.goto();
    return home;
  }

  // テナントの欄を押して、切り替えのメニューを開く。狭い画面のサイドバーはシートなので、先に開閉ボタンで開く。
  public async openTenantMenu(tenantName: string): Promise<void> {
    const toggle = this.page.getByRole("button", { name: "メニューを開閉する" });
    if ((await toggle.getAttribute("aria-expanded")) === "false") {
      await toggle.click();
    }
    await this.tenantMenuButton(tenantName).click();
  }

  public async switchTenant(from: string, to: string): Promise<void> {
    await this.openTenantMenu(from);
    await this.tenantMenuItem(to).click();
  }
}

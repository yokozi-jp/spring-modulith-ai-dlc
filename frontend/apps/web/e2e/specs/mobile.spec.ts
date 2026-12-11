import { expect, test } from "../support/fixtures";
import {
  currentTenant,
  expectMembersTableFits,
  loggedOutScreens,
  openHomeWithLongTenantName,
  openMembersTable,
  screens,
} from "../support/screens";

// 幅 320px（WCAG 2.2 SC 1.4.10 Reflow）と 390px の画面で、横スクロールが出ないことと、axe の違反がないことを確かめる。幅は playwright.config.ts の mobile-* project が決める。
// jsdom は layout を計算しないので、実ブラウザで確かめられるのは E2E だけである（docs/frontend/screen-size-and-responsive.md）。
// 表は表の領域の中で横にスクロールしてよい（Table の div）。ページ全体があふれたときだけ失敗にする。
test.describe("横スクロールなしで使える", () => {
  for (const screen of screens) {
    test(screen.name, async ({ app, expectNoHorizontalScroll, expectNoA11yViolations }) => {
      await screen.open(app);

      await expectNoHorizontalScroll(screen.name);
      await expectNoA11yViolations(screen.name);
    });
  }

  // シートは開くまで描画されないので、長いテナント名を含む開いた状態を別に確かめる。
  test("サイドバーを開いた状態", async ({
    app,
    expectNoHorizontalScroll,
    expectNoA11yViolations,
  }) => {
    await openHomeWithLongTenantName(app);
    await app.page.getByRole("button", { name: "メニューを開閉する" }).click();
    const dialog = app.page.getByRole("dialog", { name: "メニュー" });

    await expect(dialog.getByText(currentTenant.tenantName)).toBeVisible();
    await expect(dialog.getByRole("link", { name: "メンバー管理" })).toBeVisible();
    await expectNoHorizontalScroll("サイドバーを開いた状態");
    await expectNoA11yViolations("サイドバーを開いた状態");
  });

  test("メンバーの表は表の領域の中でスクロールせず、役割の値が読める", async ({ app }) => {
    await openMembersTable(app);

    await expectMembersTableFits(app);
  });

  // 上位の項目を隠すと、メンバー管理からホームへ戻る手段が無くなる。
  test("パンくずのアプリ名のリンクが、ホームへ戻る手段として見える", async ({ app }) => {
    await openMembersTable(app);

    const breadcrumb = app.page.getByRole("banner").getByRole("navigation", { name: "現在位置" });

    await expect(breadcrumb.getByRole("link", { name: "デモアプリケーション" })).toBeVisible();
    await expect(breadcrumb.getByText("メンバー管理")).toBeVisible();
  });

  test.describe("ログアウトした後", () => {
    // 共有の storageState のセッションを終わらせないよう、専用の context でログインする。
    test.use({ storageState: { cookies: [], origins: [] } });

    for (const screen of loggedOutScreens) {
      test(screen.name, async ({ page, expectNoHorizontalScroll, expectNoA11yViolations }) => {
        await screen.open(page);

        await expectNoHorizontalScroll(screen.name);
        await expectNoA11yViolations(screen.name);
      });
    }
  });
});

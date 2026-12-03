import { test } from "../support/fixtures";
import { loggedOutScreens, screens } from "../support/screens";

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

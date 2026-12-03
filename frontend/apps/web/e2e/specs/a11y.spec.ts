import { test } from "../support/fixtures";
import { loggedOutScreens, screens } from "../support/screens";

// 画面ごとに、配色の組ごとに axe を流す（ADR-142）。Keycloak のログインの画面はこの repo の画面ではないので含めない。
// 配色の組を足すときは、variants に 1 行足す。幅は playwright.config.ts の mobile-* project が決める。
const variants = [
  { name: "ライト", use: { colorScheme: "light" } },
  { name: "ダーク", use: { colorScheme: "dark" } },
] as const;

for (const variant of variants) {
  test.describe(variant.name, () => {
    test.use(variant.use);

    for (const screen of screens) {
      test(`${screen.name}に axe の違反がない`, async ({ app, expectNoA11yViolations }) => {
        await screen.open(app);

        await expectNoA11yViolations(screen.name);
      });
    }

    test.describe("ログアウトした後", () => {
      // 共有の storageState のセッションを終わらせないよう、専用の context でログインする。
      test.use({ storageState: { cookies: [], origins: [] } });

      for (const screen of loggedOutScreens) {
        test(`${screen.name}に axe の違反がない`, async ({ page, expectNoA11yViolations }) => {
          await screen.open(page);

          await expectNoA11yViolations(screen.name);
        });
      }
    });
  });
}

import { expect, test } from "../support/fixtures";
import { loggedOutScreens, screens } from "../support/screens";
import { appearanceOf } from "../support/shared-screens";

// 画面ごとに、配色の組ごとに axe を流す（ADR-142）。Keycloak のログインの画面はこの repo の画面ではないので含めない。
// 配色の組を足すときは、variants に 1 行足す。この spec は desktop の幅で流す（幅の検査は mobile.spec.ts）。
// colorScheme は OS の設定、theme は利用者が選んで保存した配色、scheme は画面に出るはずの配色である。
const variants = [
  { name: "ライト", scheme: "light", use: { colorScheme: "light" } },
  { name: "ダーク", scheme: "dark", use: { colorScheme: "dark" } },
  {
    name: "OS がライトでダークを選んだ",
    scheme: "dark",
    use: { colorScheme: "light", theme: "dark" },
  },
  {
    name: "OS がダークでライトを選んだ",
    scheme: "light",
    use: { colorScheme: "dark", theme: "light" },
  },
] as const;

for (const variant of variants) {
  test.describe(variant.name, () => {
    test.use(variant.use);

    for (const screen of screens) {
      test(`${screen.name}に axe の違反がない`, async ({ app, expectNoA11yViolations }) => {
        await screen.open(app);

        // 配色が組のとおりでないと、axe は別の配色を検査して通る。
        expect(await appearanceOf(app.page)).toMatchObject({ scheme: variant.scheme });
        await expectNoA11yViolations(screen.name);
      });
    }

    test.describe("ログアウトした後", () => {
      // 共有の storageState のセッションを終わらせないよう、専用の context でログインする。
      test.use({ storageState: { cookies: [], origins: [] } });

      for (const screen of loggedOutScreens) {
        test(`${screen.name}に axe の違反がない`, async ({ page, expectNoA11yViolations }) => {
          await screen.open(page);

          expect(await appearanceOf(page)).toMatchObject({ scheme: variant.scheme });
          await expectNoA11yViolations(screen.name);
        });
      }
    });
  });
}

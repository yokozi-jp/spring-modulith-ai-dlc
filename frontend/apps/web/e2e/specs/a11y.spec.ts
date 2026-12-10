import { expect, test } from "../support/fixtures";
import { loggedOutScreens, screens } from "../support/screens";
import { appearanceOf } from "../support/shared-screens";

// 画面ごとに、配色の組ごとに axe を流す（ADR-142）。Keycloak のログインの画面はこの repo の画面ではないので含めない。
// 配色の組を足すときは、variants に 1 行足す。この spec は desktop の幅で流す（幅の検査は mobile.spec.ts）。
const variants = [
  { name: "ライト", expectedScheme: "light", use: { colorScheme: "light" } },
  { name: "ダーク", expectedScheme: "dark", use: { colorScheme: "dark" } },
  {
    name: "OS がライトでダークを選んだ",
    expectedScheme: "dark",
    use: { colorScheme: "light", storedTheme: "dark" },
  },
  {
    name: "OS がダークでライトを選んだ",
    expectedScheme: "light",
    use: { colorScheme: "dark", storedTheme: "light" },
  },
] as const;

for (const variant of variants) {
  test.describe(variant.name, () => {
    test.use(variant.use);

    for (const screen of screens) {
      test(`${screen.name}に axe の違反がない`, async ({ app, expectNoA11yViolations }) => {
        await screen.open(app);

        expect(await appearanceOf(app.page)).toMatchObject({ scheme: variant.expectedScheme });
        await expectNoA11yViolations(screen.name);
      });
    }

    test.describe("ログアウトした後", () => {
      // 共有の storageState のセッションを終わらせないよう、専用の context でログインする。
      test.use({ storageState: { cookies: [], origins: [] } });

      for (const screen of loggedOutScreens) {
        test(`${screen.name}に axe の違反がない`, async ({ page, expectNoA11yViolations }) => {
          await screen.open(page);

          expect(await appearanceOf(page)).toMatchObject({ scheme: variant.expectedScheme });
          await expectNoA11yViolations(screen.name);
        });
      }
    });
  });
}

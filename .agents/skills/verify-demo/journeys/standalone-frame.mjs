// アプリシェルの外の画面に、ヘッダー（アプリ名と配色の切替）とフッターが出て、サイドバーが出ないことを確かめる。
// features/standalone-frame.md の `frame-screens`、`frame-theme`、`frame-narrow`。
// viewport=390x844 を渡すと、狭い画面の見え方を確かめる（既定は 1280x900）。
export const login = false;

const screens = [
  { path: "/logged-out", label: "logged-out", heading: "ログアウトしました" },
  { path: "/login-failed", label: "login-failed", heading: "ログインできませんでした" },
  { path: "/session-expired", label: "session-expired", heading: "ログインの有効期限が切れました" },
  { path: "/tenant-changed", label: "tenant-changed", heading: "別のタブでテナントが切り替わりました" },
  { path: "/no-such-page", label: "not-found", heading: "ページが見つかりません" },
];

export default async function ({ page, expect, step }) {
  const header = page.getByRole("banner");
  for (const { path, label, heading } of screens) {
    await page.goto(path);
    await expect(page.getByRole("main").getByRole("heading", { level: 1, name: heading })).toBeVisible();
    await expect(header.getByText("デモアプリケーション")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toContainText("Copyright");
    await expect(page.getByRole("navigation")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "メニューを開閉する" })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth), `${path} の横あふれ`).toBe(false);
    await step(label);
  }

  await page.goto("/logged-out");
  await header.getByRole("button", { name: "ダークモードに切り替える" }).click();
  await expect(header.getByRole("button", { name: "ライトモードに切り替える" })).toBeVisible();
  expect(await page.evaluate(() => [...document.documentElement.classList])).toStrictEqual(["dark"]);
  await page.waitForFunction(() => document.getAnimations().length === 0);
  await step("logged-out-dark");
}

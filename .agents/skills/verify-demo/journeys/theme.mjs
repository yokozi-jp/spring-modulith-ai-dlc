// ヘッダーの配色の切替が、画面の配色を変え、選択を保存し、再読み込みの後も保つことを確かめる。
// features/theme.md の `theme-toggle`、`theme-persist`、`theme-narrow`。
// viewport=390x844 を渡すと、狭い画面の見え方を確かめる（既定は 1280x900）。
export default async function ({ page, expect, step, screensOf, record }) {
  const header = page.getByRole("banner");
  const toDark = header.getByRole("button", { name: "ダークモードに切り替える" });
  const toLight = header.getByRole("button", { name: "ライトモードに切り替える" });
  const appearance = () =>
    page.evaluate(() => ({
      classes: [...document.documentElement.classList],
      background: getComputedStyle(document.body).backgroundColor,
      stored: localStorage.getItem("theme"),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }));

  // ボタンは transition-all で色が移るので、切り替えた直後の screenshot は途中の色になる。アニメーションが終わるまで待つ。
  const settle = () => page.waitForFunction(() => document.getAnimations().length === 0);

  await expect(toDark).toBeVisible();
  const light = await appearance();
  record("light", JSON.stringify(light));
  expect(light.classes).toStrictEqual(["light"]);
  expect(light.stored).toBeNull();
  expect(light.overflow).toBe(false);
  await step("home-light");

  await toDark.click();
  await expect(toLight).toBeVisible();
  await settle();
  const dark = await appearance();
  record("dark", JSON.stringify(dark));
  expect(dark.classes).toStrictEqual(["dark"]);
  expect(dark.stored).toBe("dark");
  expect(dark.background).not.toBe(light.background);
  expect(dark.overflow).toBe(false);
  await step("home-dark");

  await page.reload();
  await expect(toLight).toBeVisible();
  const reloaded = await appearance();
  record("reloaded", JSON.stringify(reloaded));
  expect(reloaded.classes).toStrictEqual(["dark"]);
  expect(reloaded.background).toBe(dark.background);
  await step("home-dark-after-reload");

  const { tenants } = screensOf(page);
  await tenants.goto();
  await expect(tenants.heading).toBeVisible();
  expect((await appearance()).classes).toStrictEqual(["dark"]);
  await step("tenants-dark");

  await toLight.click();
  await expect(toDark).toBeVisible();
  await settle();
  const back = await appearance();
  expect(back.classes).toStrictEqual(["light"]);
  expect(back.stored).toBe("light");
  expect(back.background).toBe(light.background);
  await step("tenants-light-again");
}

// ヘッダーのパンくずが、広い画面でも狭い画面でも「アプリ名 > 画面の名前」をすべて出すことを確かめる。
// features/breadcrumb.md の `breadcrumb-current`、`breadcrumb-app-link`、`breadcrumb-narrow`。
// viewport=390x844 を渡すと、狭い画面の見え方を確かめる（既定は 1280x900）。
const APP = "デモアプリケーション";

export default async function ({ page, expect, step, screensOf, record, webOrigin }) {
  const header = page.getByRole("banner");
  const breadcrumb = header.getByRole("navigation", { name: "現在位置" });

  // 現在の画面だけが aria-current="page" を持つ。アプリ名はホームへのリンクで、どの幅でも見える。
  // 現在の画面がアプリ名のときは、リンクも区切りもない。
  async function expectBreadcrumb(current) {
    await expect(breadcrumb).toBeVisible();
    await expect(breadcrumb.getByText(current, { exact: true })).toHaveAttribute("aria-current", "page");
    const links = breadcrumb.getByRole("link");
    const separators = breadcrumb.locator('[data-slot="breadcrumb-separator"]');
    if (current === APP) {
      await expect(links).toHaveCount(0);
      await expect(separators).toHaveCount(0);
      return;
    }
    await expect(links).toHaveCount(1);
    await expect(links.first()).toHaveText(APP);
    await expect(links.first()).toHaveAttribute("href", "/");
    await expect(links.first()).not.toHaveAttribute("aria-current");
    await expect(separators).toHaveCount(1);
    await expect(links.first()).toBeVisible();
    await expect(separators).toBeVisible();
  }

  await expect(header.getByRole("separator")).toHaveCount(1);
  await expect(header.getByRole("separator")).toHaveAttribute("aria-orientation", "vertical");
  await expectBreadcrumb(APP);
  record("homeCrumb", await breadcrumb.innerText());
  await step("home");

  await page.goto("/members");
  await expect(page).toHaveURL(`${webOrigin}/members`);
  await expect(page.getByRole("heading", { level: 1, name: "権限がありません" })).toBeVisible();
  await expectBreadcrumb("メンバー管理");
  record("membersCrumb", await breadcrumb.innerText());
  const overflow = await header.evaluate((element) => element.scrollWidth - element.clientWidth);
  record("headerOverflowPx", overflow);
  expect(overflow, "ヘッダーの横のあふれ").toBeLessThanOrEqual(0);
  await step("members");

  // アプリ名のリンクを押すと、ホームへ移り、アプリ名だけが現在の画面になる。
  await breadcrumb.getByRole("link", { name: APP }).click();
  await expect(page).toHaveURL(`${webOrigin}/`);
  await expectBreadcrumb(APP);
  await step("app-link-to-home");

  const { tenants } = screensOf(page);
  await tenants.goto();
  await expect(tenants.heading).toBeVisible();
  await expectBreadcrumb("テナントを選ぶ");
  record("tenantsCrumb", await breadcrumb.innerText());
  await step("tenants");
}

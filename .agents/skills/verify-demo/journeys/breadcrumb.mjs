// ヘッダーのパンくずが「アプリ名 > 画面の名前」を出し、狭い画面では現在の画面だけにすることを確かめる。
// features/breadcrumb.md の `breadcrumb-current`、`breadcrumb-app-link`、`breadcrumb-narrow`。
// viewport=390x844 を渡すと、狭い画面の見え方を確かめる（既定は 1280x900）。
const APP = "デモアプリケーション";
const WIDE_FROM = 768;

export default async function ({ page, expect, step, screensOf, record, webOrigin }) {
  const isWide = (page.viewportSize()?.width ?? 0) >= WIDE_FROM;
  const header = page.getByRole("banner");
  const breadcrumb = header.getByRole("navigation", { name: "現在位置" });

  // 現在の画面は aria-current="page" で、リンクではない。
  async function expectCurrentPage(name) {
    await expect(breadcrumb).toBeVisible();
    await expect(breadcrumb.getByText(name, { exact: true })).toHaveAttribute("aria-current", "page");
    await expect(breadcrumb.getByRole("link", { name })).toHaveCount(0);
  }

  // 上位のアプリ名は、広い画面ではリンク、狭い画面では隠す。
  async function expectAppLink() {
    // getByRole は隠れた要素を除くので、狭い画面で隠れていることを確かめるために includeHidden を付ける。
    const app = breadcrumb.getByRole("link", { name: APP, includeHidden: true });
    await expect(app).toHaveAttribute("href", "/");
    await expect(app).not.toHaveAttribute("aria-current");
    if (isWide) {
      await expect(app).toBeVisible();
    } else {
      await expect(app).toBeHidden();
    }
  }

  async function expectNoHeaderOverflow(key) {
    const overflow = await header.evaluate((element) => element.scrollWidth - element.clientWidth);
    record(key, overflow);
    expect(overflow, "ヘッダーの横のあふれ").toBeLessThanOrEqual(0);
  }

  await expect(header.getByRole("separator")).toHaveCount(1);
  await expect(header.getByRole("separator")).toHaveAttribute("aria-orientation", "vertical");
  await expectCurrentPage(APP);
  await expect(breadcrumb.getByRole("link")).toHaveCount(0);
  record("homeCrumb", await breadcrumb.innerText());
  await step("home");

  await page.goto("/members");
  await expect(page).toHaveURL(`${webOrigin}/members`);
  await expect(page.getByRole("heading", { level: 1, name: "権限がありません" })).toBeVisible();
  await expectCurrentPage("メンバー管理");
  await expectAppLink();
  record("membersCrumb", await breadcrumb.innerText());
  await expectNoHeaderOverflow("membersHeaderOverflowPx");
  await step("members");

  const { tenants } = screensOf(page);
  await tenants.goto();
  await expect(tenants.heading).toBeVisible();
  await expectCurrentPage("テナントを選ぶ");
  await expectAppLink();
  record("tenantsCrumb", await breadcrumb.innerText());
  await step("tenants");

  // アプリ名のリンクを押すと、ホームへ移り、アプリ名だけが現在の画面になる（広い画面だけ。狭い画面ではリンクを隠している）。
  if (isWide) {
    await page.goto("/members");
    await breadcrumb.getByRole("link", { name: APP }).click();
    await expect(page).toHaveURL(`${webOrigin}/`);
    await expectCurrentPage(APP);
    await expect(breadcrumb.getByRole("link")).toHaveCount(0);
    await step("app-link-to-home");
  }
}

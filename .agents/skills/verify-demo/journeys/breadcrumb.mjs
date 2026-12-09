// ヘッダーのパンくずが、今の画面の名前を現在の画面として出し、移動に追従し、狭い画面でも出ることを確かめる。
// features/breadcrumb.md の `breadcrumb-current`、`breadcrumb-follows-navigation`、`breadcrumb-narrow`。
export default async function ({ page, expect, step, screensOf, record, webOrigin }) {
  const header = page.getByRole("banner");
  const breadcrumb = header.getByRole("navigation", { name: "現在位置" });

  async function expectCurrentPage(name) {
    await expect(breadcrumb).toBeVisible();
    const current = breadcrumb.getByText(name, { exact: true });
    await expect(current).toHaveAttribute("aria-current", "page");
    await expect(breadcrumb.getByRole("link")).toHaveCount(0);
    return current;
  }

  await expect(page.getByRole("complementary", { name: "メニュー" }).getByText("サンプル商事")).toBeVisible();
  await expectCurrentPage("ホーム");
  await expect(header.getByRole("separator")).toHaveCount(1);
  await expect(header.getByRole("separator")).toHaveAttribute("aria-orientation", "vertical");
  record("homeCrumb", await breadcrumb.innerText());
  await step("home");

  await page.getByRole("complementary", { name: "メニュー" }).getByRole("link", { name: "メンバー管理" }).click();
  await expect(page).toHaveURL(`${webOrigin}/members`);
  await expectCurrentPage("メンバー管理");
  await expect(breadcrumb.getByText("ホーム")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "権限がありません" })).toBeVisible();
  record("membersCrumb", await breadcrumb.innerText());
  await step("members");

  const { tenants } = screensOf(page);
  await tenants.goto();
  await expect(tenants.heading).toBeVisible();
  await expectCurrentPage("テナントを選ぶ");
  record("tenantsCrumb", await breadcrumb.innerText());
  await step("tenants");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
  await expectCurrentPage("ホーム");
  const overflow = await header.evaluate((element) => element.scrollWidth - element.clientWidth);
  record("headerOverflowPx", overflow);
  expect(overflow, "狭い画面のヘッダーの横のあふれ").toBeLessThanOrEqual(0);
  await step("home-narrow");
}

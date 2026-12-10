// 選んだテナントの表示、一般の所属での所属の管理の拒否、サイドバーからのテナントの切り替えを確かめる。
// features/tenancy.md の `tenancy-current`、`tenancy-members-forbidden`、`tenancy-switch`。
async function currentTenantName(page) {
  const response = await page.request.get("/api/v1/current-tenant");
  if (response.status() !== 200) throw new Error(`GET /api/v1/current-tenant が ${response.status()} を返しました`);
  return (await response.json()).tenantName;
}

export default async function ({ page, expect, step, screensOf, openSidebar, record, webOrigin }) {
  // drive.mjs の login() が、テナントを選ぶ画面でサンプル商事を選んでトップページへ戻した状態から始める。
  await openSidebar();
  // 広い幅のサイドバーは complementary、狭い幅のシートは dialog である。
  const sidebar = page.getByRole("complementary", { name: "メニュー" }).or(page.getByRole("dialog", { name: "メニュー" }));
  await expect(sidebar.getByText("サンプル商事")).toBeVisible();
  const current = await currentTenantName(page);
  record("currentTenant", current);
  expect(current).toBe("サンプル商事");
  await step("home-trading");

  await page.getByRole("link", { name: "メンバー管理" }).click();
  await expect(page).toHaveURL(`${webOrigin}/members`);
  await expect(page.getByRole("heading", { level: 1, name: "権限がありません" })).toBeVisible();
  await step("members-forbidden");

  const { tenants } = screensOf(page);
  await tenants.goto();
  await expect(tenants.heading).toBeVisible();
  await expect(tenants.tenantButton("サンプル商事")).toBeVisible();
  await step("tenants");

  // サイドバー上部の今のテナントを押し、切り替え先を選ぶ。成功すると文書を `/` で読み直す（tenancy.switchTenant）。
  await page.goto(webOrigin);
  await openSidebar();
  await page.getByRole("button", { name: "サンプル商事" }).click();
  await expect(page.getByRole("menuitem", { name: "サンプル物産" })).toBeVisible();
  await step("tenant-menu");
  await page.getByRole("menuitem", { name: "サンプル物産" }).click();
  await expect(page).toHaveURL(`${webOrigin}/`);
  // 文書を読み直すと、狭い幅のシートは閉じた状態に戻る。
  await openSidebar();
  // メニューの項目も「サンプル物産」と読めるので、読み直した後にだけ現れる、今のテナントのボタンを待つ。
  await expect(page.getByRole("button", { name: "サンプル物産" })).toBeVisible();
  const switched = await currentTenantName(page);
  record("tenantAfterSwitch", switched);
  expect(switched).toBe("サンプル物産");
  await step("tenant-switched");
}

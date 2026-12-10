// 選んだテナントの表示、一般の所属での所属の管理の拒否、選び直しの拒否を確かめる。
// features/tenancy.md の `tenancy-current`、`tenancy-members-forbidden`、`tenancy-reselect-rejected`。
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

  // 1 つのセッションで選べるテナントは 1 回だけで、切り替えるにはログインし直す（tenancy.chooseDescription）。
  await tenants.tenantButton("サンプル物産").click();
  await expect(page.getByRole("main").getByRole("status")).toHaveText("テナントはすでに選ばれています");
  await expect(page).toHaveURL(`${webOrigin}/tenants`);
  const after = await currentTenantName(page);
  record("tenantAfterReselect", after);
  expect(after).toBe("サンプル商事");
  await step("reselect-rejected");
}

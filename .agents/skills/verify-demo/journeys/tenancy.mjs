// 選んだテナントの表示、一般の所属での所属の管理の拒否、テナントの切り替えを確かめる。
// features/tenancy.md の `tenancy-current`、`tenancy-members-forbidden`、`tenancy-switch`。
async function currentTenantName(page) {
  const response = await page.request.get("/api/v1/current-tenant");
  if (response.status() !== 200) throw new Error(`GET /api/v1/current-tenant が ${response.status()} を返しました`);
  return (await response.json()).tenantName;
}

export default async function ({ page, expect, step, screensOf, record, webOrigin }) {
  // drive.mjs の login() が、テナントを選ぶ画面でサンプル商事を選んでトップページへ戻した状態から始める。
  await expect(page.getByText("テナント：サンプル商事")).toBeVisible();
  const current = await currentTenantName(page);
  record("currentTenant", current);
  expect(current).toBe("サンプル商事");
  await step("home-trading");

  await page.getByRole("link", { name: "所属を管理する" }).click();
  await expect(page).toHaveURL(`${webOrigin}/members`);
  await expect(page.getByRole("heading", { level: 1, name: "権限がありません" })).toBeVisible();
  await step("members-forbidden");

  const { tenants } = screensOf(page);
  await tenants.goto();
  await expect(tenants.heading).toBeVisible();
  await expect(tenants.tenantButton("サンプル商事")).toBeVisible();
  await step("tenants");

  await tenants.tenantButton("サンプル物産").click();
  await expect(page).toHaveURL(`${webOrigin}/`);
  await expect(page.getByText("テナント：サンプル物産")).toBeVisible();
  const switched = await currentTenantName(page);
  record("switchedTenant", switched);
  expect(switched).toBe("サンプル物産");
  await step("home-goods");
}

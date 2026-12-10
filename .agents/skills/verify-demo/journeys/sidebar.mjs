// デスクトップのサイドバーが幅 48px のアイコンの帯へ閉じ、項目名のツールチップを出し、縁で開き直せることと、狭い画面ではシートのままであることを確かめる。
// features/sidebar.md の `sidebar-icon-strip`、`sidebar-tooltip`、`sidebar-rail`、`sidebar-mobile-sheet`。
export default async function ({ page, expect, step, record }) {
  const sidebar = page.getByRole("complementary", { name: "メニュー" });
  const membersLink = sidebar.getByRole("link", { name: "メンバー管理" });
  const toggle = page.getByRole("button", { name: "メニューを開閉する" });
  const rail = page.getByRole("button", { name: "メニューの幅を切り替える" });
  const widthOfSidebar = async () => (await sidebar.boundingBox())?.width;

  await expect(sidebar.getByText("サンプル商事")).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect.poll(widthOfSidebar).toBe(256);
  await expect(sidebar.getByText("メンバー管理", { exact: true })).toBeVisible();
  await step("open");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect.poll(widthOfSidebar).toBe(48);
  record("stripWidthPx", await widthOfSidebar());
  await expect(membersLink).toBeVisible();
  const tenantName = await sidebar.getByText("サンプル商事").boundingBox();
  record("stripTenantNameBox", `${tenantName?.width}x${tenantName?.height}`);
  expect(tenantName?.width, "帯のテナント名は見えない幅（0 か 1px）に畳まれる").toBeLessThanOrEqual(1);
  await step("icon-strip");

  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(membersLink).toBeFocused();
  await expect(page.getByText("メンバー管理", { exact: true })).toHaveCount(2);
  record("tooltipOnFocus", true);
  await step("tooltip-on-focus");

  await page.mouse.move(0, 0);
  await page.getByRole("heading", { level: 1 }).hover();
  await membersLink.hover();
  await expect(page.getByText("メンバー管理", { exact: true })).toHaveCount(2);
  await step("tooltip-on-hover");

  await rail.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect.poll(widthOfSidebar).toBe(256);
  await step("reopened-by-rail");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
  await expect(rail).toBeHidden();
  await toggle.click();
  const dialog = page.getByRole("dialog", { name: "メニュー" });
  await expect(dialog.getByRole("link", { name: "メンバー管理" })).toBeVisible();
  await step("mobile-sheet");
}

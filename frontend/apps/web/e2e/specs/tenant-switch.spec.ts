import { expectedTenantHeader } from "@frontend/api/expected-tenant";
import type { MembershipResponse } from "@frontend/api/models";
import { FindCurrentTenantResponse } from "@frontend/api/zod/tenancy/tenancy.zod";
import type { Page, Response } from "@playwright/test";

import type { HomePage } from "../page-objects/home-page";
import { logIn } from "../support/environment";
import { expect, test } from "../support/fixtures";
import { homeHeading } from "../support/shared-screens";

// テナントを切り替えるとセッションの選択が変わり、共有の storageState を使う並列のテストのテナントも変わる。専用の context でログインする。
test.use({ storageState: { cookies: [], origins: [] } });

// ログインしてサンプル商事を選び、選んだテナントを API から読む。
const logInAndReadTenant = async (page: Page): Promise<MembershipResponse> => {
  await logIn(page);
  await expect(homeHeading(page)).toBeVisible();
  const response = await page.request.get("/api/v1/current-tenant");
  return FindCurrentTenantResponse.parse(await response.json());
};

// サイドバーのメンバー管理へ移り、メンバーの一覧の要求の応答を返す。
const openMembers = async (page: Page, homePage: HomePage): Promise<Response> => {
  const members = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/v1/current-tenant/members",
  );
  await homePage.membersLink.click();
  return members;
};

// 要求が、文書が最初に見たテナント（before）の ID を添えて送られ、403 で拒まれたことを確かめる。
// 拒否の type（/problems/tenant-mismatch）は、SPA が /tenant-changed へ移ることで確かめる。移った後は応答の本文を読めない。
const expectRejectedWithTenantOf = async (
  response: Response,
  before: MembershipResponse,
): Promise<void> => {
  expect(before.tenantName).toBe("サンプル商事");
  expect(await response.request().headerValue(expectedTenantHeader)).toBe(before.tenantId);
  expect(response.status()).toBe(403);
};

// SPA は、文書が最初に見たテナントの ID を expectedTenantHeader で添え、サーバーが選択中のテナントと照合する（ADR-153）。
// 同じ browser context の 2 つのタブはセッションを共有するので、片方の切り替えがもう片方の古い画面に効く。
// test-user はどちらのテナントでも管理者でなく、画面から更新を送れないので、古いタブの次の要求はメンバーの一覧の読み取りにする。
// 読み取りも header があれば照合されるので、権限の検査より先に不一致の 403 になる。
test("別のタブでテナントを切り替えると、古いタブの次の要求は前のテナントの ID を添えて拒まれ、テナントが切り替わった画面に移る", async ({
  page,
  homePage,
  tenantChangedPage,
}) => {
  const before = await logInAndReadTenant(page);
  const otherTab = await homePage.openInNewTab();
  await otherTab.switchTenant("サンプル商事", "サンプル物産");
  await expect(otherTab.tenantMenuButton("サンプル物産")).toBeVisible();

  await expectRejectedWithTenantOf(await openMembers(page, homePage), before);
  await expect(page).toHaveURL("/tenant-changed");
  await expect(tenantChangedPage.heading).toBeVisible();

  await tenantChangedPage.reopenTopLink.click();

  await expect(homeHeading(page)).toBeVisible();
  await expect(homePage.tenantMenuButton("サンプル物産")).toBeVisible();
});

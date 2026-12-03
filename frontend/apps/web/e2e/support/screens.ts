import type {
  MembershipListResponse,
  MembershipResponse,
  TenantMembersDetailsResponse,
} from "@frontend/api/models";
import type { Page, Route } from "@playwright/test";

import { logIn } from "./environment.ts";
import type { App } from "./fixtures.ts";
import { expect } from "./fixtures.ts";
import {
  expectLoggedOutPage,
  homeHeading,
  loginFailedHeading,
  logoutButton,
  membersForbiddenHeading,
  membersHeading,
  notFoundHeading,
  sessionExpiredHeading,
  tenantsHeading,
} from "./shared-screens.ts";

// tenant_name の上限は 100 字。折り返せる名前と、折り返す位置のない名前で、幅の狭い画面があふれるかを確かめる。
const longTenantNames = ["あ".repeat(100), "x".repeat(100)];

// UUID の長い userId を持つ行。幅の狭い画面で表があふれるかを確かめるため、役割は ADMIN と MEMBER の両方にする。
const members: TenantMembersDetailsResponse = {
  lockNo: 1,
  items: [
    { userId: "0b6f2c1e-4d3a-4e5f-8a7b-9c0d1e2f3a4b", role: "ADMIN" },
    { userId: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", role: "MEMBER" },
  ],
};

const memberships: MembershipListResponse = {
  items: longTenantNames.map((tenantName, index) => ({
    tenantId: `6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4${index}`,
    tenantName,
  })),
};

const currentTenant: MembershipResponse = {
  tenantId: "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a40",
  tenantName: longTenantNames[1] ?? "",
};

const fulfillJson =
  (json: object) =>
  (route: Route): Promise<void> =>
    route.fulfill({ json });

// open は画面を開き、開き終えるまで待つ。検査はその後に流す（a11y.spec.ts、mobile.spec.ts）。
export const screens: { name: string; open: (app: App) => Promise<void> }[] = [
  {
    name: "トップ",
    open: async ({ page }) => {
      await page.goto("/");
      await expect(homeHeading(page)).toBeVisible();
    },
  },
  {
    // 空の一覧ではなく表を検査するため、自分の注文を 1 つ作ってから開く。
    name: "注文の一覧",
    open: async ({ createOrder, orderListPage }) => {
      const { code } = await createOrder();
      await orderListPage.goto();
      await expect(orderListPage.codeCell(code)).toBeVisible();
    },
  },
  {
    name: "注文の作成",
    open: async ({ orderCreatePage }) => {
      await orderCreatePage.goto();
      await expect(orderCreatePage.heading).toBeVisible();
    },
  },
  {
    name: "注文の作成の検証エラー",
    open: async ({ orderCreatePage }) => {
      await orderCreatePage.goto();
      await orderCreatePage.submitButton.click();
      // 文言を欄に結び付ける方法そのものを axe が検査するので、待つのは誤りの印だけにする。
      await expect(orderCreatePage.customerOrderCodeInput).toHaveAttribute("aria-invalid", "true");
    },
  },
  {
    name: "下書きの注文の詳細",
    open: async ({ createOrder, orderDetailPage }) => {
      await createOrder();
      await expect(orderDetailPage.cancelButton).toBeVisible();
    },
  },
  {
    name: "確定済みの注文の詳細",
    open: async ({ createOrder, orderDetailPage }) => {
      await createOrder({ status: "確定済み" });
      // 決済の欄は自分で読み直す間に文言を変えるので、決済済みになってから検査する。
      await expect(orderDetailPage.paymentStatus).toHaveText("決済済み", {
        timeout: orderDetailPage.paymentTextTimeoutMs,
      });
    },
  },
  {
    name: "注文の詳細の 404",
    open: async ({ page }) => {
      await page.goto(`/orders/${crypto.randomUUID()}`);
      await expect(notFoundHeading(page)).toBeVisible();
      await expect(logoutButton(page)).toBeVisible();
    },
  },
  {
    // test-user はどちらのテナントでも管理者でないので、権限がないことを示す画面になる。
    name: "メンバー",
    open: async ({ page }) => {
      await page.goto("/members");
      await expect(membersForbiddenHeading(page)).toBeVisible();
    },
  },
  {
    // 表を検査するため、一覧の API を管理者の応答に置き換える。test-user は管理者でないので、実際の API では表を出せない。
    // 置き換えた画面は a11y.spec.ts と mobile.spec.ts の両方が流す。置き換えてよい場面は docs/e2e/testing-strategy.md の「自分の API の置き換え」にある。
    name: "メンバーの表",
    open: async ({ page }) => {
      await page.route("**/api/v1/current-tenant/members", fulfillJson(members));
      await page.goto("/members");
      await expect(membersHeading(page)).toBeVisible();
    },
  },
  {
    name: "テナントの選択",
    open: async ({ page }) => {
      await page.goto("/tenants");
      await expect(tenantsHeading(page)).toBeVisible();
    },
  },
  {
    name: "テナントの選択の長い名前",
    open: async ({ page }) => {
      await page.route("**/api/v1/memberships", fulfillJson(memberships));
      await page.goto("/tenants");
      await expect(tenantsHeading(page)).toBeVisible();
    },
  },
  {
    // 現在のテナントの名前は、テナントの下のすべての画面の上部に出る。
    name: "トップの長いテナント名",
    open: async ({ page }) => {
      await page.route("**/api/v1/current-tenant", fulfillJson(currentTenant));
      await page.goto("/");
      await expect(homeHeading(page)).toBeVisible();
    },
  },
  {
    name: "404",
    open: async ({ page }) => {
      await page.goto("/no-such-page");
      await expect(notFoundHeading(page)).toBeVisible();
    },
  },
  {
    name: "ログインの失敗",
    open: async ({ page }) => {
      await page.goto("/login-failed");
      await expect(loginFailedHeading(page)).toBeVisible();
    },
  },
  {
    name: "ログインの有効期限切れ",
    open: async ({ page }) => {
      await page.goto("/session-expired");
      await expect(sessionExpiredHeading(page)).toBeVisible();
    },
  },
];

// 専用の context でログインしてからログアウトし、ログアウト後の画面に着くまで待つ。
const prepareLoggedOut = async (page: Page): Promise<void> => {
  // 共有の storageState のままログアウトすると、並列のテストのセッションが終わる。
  const cookies = await page.context().cookies();
  if (cookies.length > 0) {
    throw new Error("loggedOutScreens は、空の storageState の describe の中で使う。");
  }
  await logIn(page);
  await logoutButton(page).click();
  await expectLoggedOutPage(page);
};

// ログアウトした後の画面。空の storageState の describe の中で使う。
export const loggedOutScreens: { name: string; open: (page: Page) => Promise<void> }[] = [
  { name: "ログアウト後の画面", open: prepareLoggedOut },
  {
    name: "ログアウトした後の 404",
    open: async (page) => {
      await prepareLoggedOut(page);
      await page.goto("/no-such-page");
      await expect(notFoundHeading(page)).toBeVisible();
    },
  },
];

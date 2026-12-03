import type { MembershipListResponse, TenantMembersDetailsResponse } from "@frontend/api/models";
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

// UUID の長い userId を持つ行。幅の狭い画面で表があふれるかを確かめるため、役割は ADMIN と MEMBER の両方にする。
const members: TenantMembersDetailsResponse = {
  lockNo: 1,
  items: [
    { userId: "0b6f2c1e-4d3a-4e5f-8a7b-9c0d1e2f3a4b", role: "ADMIN" },
    { userId: "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b", role: "MEMBER" },
  ],
};

// tenant_name の上限（100 字）の名前。幅の狭い画面で一覧があふれるかを確かめる。
const memberships: MembershipListResponse = {
  items: [
    { tenantId: "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b", tenantName: "あ".repeat(100) },
    { tenantId: "0b6f2c1e-4d3a-4e5f-8a7b-9c0d1e2f3a4b", tenantName: "Tenant".repeat(16) },
  ],
};

const fulfillMembers = (route: Route): Promise<void> => route.fulfill({ json: members });

const fulfillMemberships = (route: Route): Promise<void> => route.fulfill({ json: memberships });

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
    // 自分の API を置き換えてよいのは、シーダーの利用者では届かない layout の状態へ着くときだけである（docs/e2e/testing-strategy.md）。
    name: "メンバーの表",
    open: async ({ page }) => {
      await page.route("**/api/v1/current-tenant/members", fulfillMembers);
      await page.goto("/members");
      await expect(membersHeading(page)).toBeVisible();
    },
  },
  {
    name: "テナントの選択の長い名前",
    open: async ({ page }) => {
      await page.route("**/api/v1/memberships", fulfillMemberships);
      await page.goto("/tenants");
      await expect(tenantsHeading(page)).toBeVisible();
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
  await logIn(page);
  await logoutButton(page).click();
  await expectLoggedOutPage(page);
};

// ログアウトした後の画面。共有の storageState のセッションを終わらせないよう、spec は空の storageState の describe の中で使う。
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

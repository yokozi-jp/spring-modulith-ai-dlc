import type {
  MembershipListResponse,
  MembershipResponse,
  TenantMembersDetailsResponse,
} from "@frontend/api/models";
import type { Page, Route } from "@playwright/test";

import { HomePage } from "../page-objects/home-page.ts";
import { TenantChangedPage } from "../page-objects/tenant-changed-page.ts";
import { logIn } from "./environment.ts";
import type { App } from "./fixtures.ts";
import { expect } from "./fixtures.ts";
import {
  expectLoggedOutPage,
  homeHeading,
  loginFailedHeading,
  logOut,
  logoutMenuItem,
  membersForbiddenHeading,
  membersHeading,
  notFoundHeading,
  openUserMenu,
  sessionExpiredHeading,
  tenantsHeading,
} from "./shared-screens.ts";

// tenant_name の上限は 100 字。折り返せる名前と、折り返す位置のない名前で、幅の狭い画面があふれるかを確かめる。
const longTenantNames = ["あ".repeat(100), "x".repeat(100)];

// UUID の長い userId を持つ 1 ページ（画面の 1 ページの件数の 20 行）。幅の狭い画面で表があふれるかを確かめるため、役割は ADMIN と MEMBER の両方にする。
// totalItems を 1 ページより多くし、押せるページ送りのボタンも検査に入れる。
const members: TenantMembersDetailsResponse = {
  lockNo: 1,
  items: [...Array.from({ length: 20 }).keys()].map((index) => ({
    userId: `0b6f2c1e-4d3a-4e5f-8a7b-${String(index).padStart(12, "0")}`,
    role: index === 0 ? "ADMIN" : "MEMBER",
  })),
  totalItems: 45,
};

// URL の glob は query string まで照合し、?page=1&limit=20 に当たらないので、一覧の要求はパスで照合する。
const isMembersList = (url: URL): boolean => url.pathname === "/api/v1/current-tenant/members";

const memberships: MembershipListResponse = {
  items: longTenantNames.map((tenantName, index) => ({
    tenantId: `6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4${index}`,
    tenantName,
  })),
};

export const currentTenant: MembershipResponse = {
  tenantId: "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a40",
  tenantName: longTenantNames[1] ?? "",
};

const fulfillJson =
  (json: object) =>
  (route: Route): Promise<void> =>
    route.fulfill({ json });

// 現在のテナントの名前は、テナントの下のすべての画面のサイドバーの上部に出る。
export const openHomeWithLongTenantName = async ({ page }: App): Promise<void> => {
  await page.route("**/api/v1/current-tenant", fulfillJson(currentTenant));
  await page.goto("/");
  await expect(homeHeading(page)).toBeVisible();
};

export const openMembersTable = async ({ page }: App): Promise<void> => {
  await page.route(isMembersList, fulfillJson(members));
  await page.goto("/members");
  await expect(membersHeading(page)).toBeVisible();
};

// メンバーの表は 3 列だけなので、スマホの幅でも表の領域の中でスクロールさせず、折り返しで収める（docs/frontend/screen-size-and-responsive.md）。
// 役割の選択は、表が収まっても文字の幅が残らないことがあるので、選んだ項目の文字の幅が入ることも確かめる。
export const expectMembersTableFits = async ({ page }: App): Promise<void> => {
  const table = page.getByRole("table");
  const overflow = await table.evaluate((element) => {
    const container = element.parentElement;
    if (container === null) {
      throw new Error("表の領域がありません");
    }
    return container.scrollWidth - container.clientWidth;
  });
  expect(overflow, "表の領域の横にあふれた幅").toBe(0);

  const clipped = await table.getByRole("combobox").evaluateAll((selects) => {
    const context = document.createElement("canvas").getContext("2d");
    if (context === null) {
      throw new Error("canvas の 2d context を取れません");
    }
    return selects
      .filter((select) => {
        if (!(select instanceof HTMLSelectElement) || select.selectedIndex < 0) {
          throw new TypeError("選んだ項目のある select ではありません");
        }
        const style = getComputedStyle(select);
        context.font = style.font;
        // 計算済みの長さは "10px" の形で返る。Number("10px") は NaN なので、単位を外す。
        const available =
          select.clientWidth -
          Number(style.paddingLeft.replace("px", "")) -
          Number(style.paddingRight.replace("px", ""));
        return (
          available < context.measureText(select.options[select.selectedIndex]?.text ?? "").width
        );
      })
      .map((select) => select.getAttribute("aria-label"));
  });
  expect(clipped, "選んだ役割の文字が入らない選択").toStrictEqual([]);
};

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
    open: openMembersTable,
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
    // 狭い画面ではサイドバーがシートで、開くまで描画されない。開いた状態は mobile.spec.ts が確かめる。
    name: "トップの長いテナント名",
    open: openHomeWithLongTenantName,
  },
  {
    // メニューは押すまで描画されないので、開いた状態を画面の 1 つとして検査する。
    name: "利用者のメニューを開いた状態",
    open: async ({ page }) => {
      await page.goto("/");
      await expect(homeHeading(page)).toBeVisible();
      await openUserMenu(page);
      await expect(logoutMenuItem(page)).toBeVisible();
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
  {
    // メニューは押すまで描画されないので、開いた状態を画面の 1 つとして検査する。開くだけで、テナントは切り替えない。
    name: "テナントの切り替えのメニューを開いた状態",
    open: async ({ page }) => {
      const home = new HomePage(page);
      await home.goto();
      await expect(homeHeading(page)).toBeVisible();
      await home.openTenantMenu("サンプル商事");
      await expect(home.tenantMenuItem("サンプル物産")).toBeVisible();
    },
  },
  {
    name: "別のタブでのテナントの切り替わり",
    open: async ({ page }) => {
      const tenantChanged = new TenantChangedPage(page);
      await tenantChanged.goto();
      await expect(tenantChanged.heading).toBeVisible();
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
  await logOut(page);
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

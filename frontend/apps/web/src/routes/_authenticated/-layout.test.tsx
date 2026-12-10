/* @vitest-environment jsdom */

import {
  getFindCurrentTenantQueryKey,
  getFindCurrentUserQueryKey,
} from "@frontend/api/endpoints/tenancy/tenancy";
import {
  getFindCurrentUserMockHandler,
  getListMembershipsMockHandler,
  getListTenantMembersMockHandler,
} from "@frontend/api/mocks/tenancy/tenancy.msw";
import { createRouter } from "@tanstack/react-router";
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vite-plus/test";

import { routeTree } from "@/routeTree.gen";
import { server } from "@/testing/msw";
import { problemResponse } from "@/testing/problem-response";
import { createTestQueryClient } from "@/testing/query-client";
import { renderRoute } from "@/testing/render-route";
import { signedInUser, tenantNotSelected, tradingTenant } from "@/testing/tenancy";

describe("ログイン後のアプリシェルのサイドバー", () => {
  it("テナントの画面では、上部にテナント名、メニューにメンバー管理、下部にログインした利用者の名前とメールアドレスを出す", async () => {
    await renderRoute("/");

    const sidebar = await screen.findByRole("complementary", { name: "メニュー" });

    await expect(within(sidebar).findByText("サンプル商事")).resolves.toBeTruthy();
    expect(
      within(within(sidebar).getByRole("navigation", { name: "主な移動先" }))
        .getByRole("link", { name: "メンバー管理" })
        .getAttribute("href"),
    ).toBe("/members");
    await expect(within(sidebar).findByText("山田 太郎")).resolves.toBeTruthy();
    expect(within(sidebar).getByText("yamada@example.test")).toBeTruthy();
    expect(within(sidebar).getByText("山")).toBeTruthy();
  });

  it("アイコンには、名前の先頭の 1 文字を出し、サロゲートペアの文字も 1 文字にする", async () => {
    server.use(getFindCurrentUserMockHandler({ ...signedInUser, name: "𠮷野 太郎" }));
    await renderRoute("/");

    const sidebar = await screen.findByRole("complementary", { name: "メニュー" });

    await expect(within(sidebar).findByText("𠮷")).resolves.toBeTruthy();
  });

  it("名前が無いときは、メールアドレスの先頭の 1 文字を出す", async () => {
    server.use(
      getFindCurrentUserMockHandler({ userId: signedInUser.userId, email: "taro@example.test" }),
    );
    await renderRoute("/");

    const sidebar = await screen.findByRole("complementary", { name: "メニュー" });

    await expect(within(sidebar).findByText("T")).resolves.toBeTruthy();
  });

  it("テナントを選ぶ画面では、テナントを読まず、メンバー管理も出さず、ログインした利用者だけを出す", async () => {
    server.use(getListMembershipsMockHandler({ items: [] }));
    const { queryClient } = await renderRoute("/tenants");

    const sidebar = await screen.findByRole("complementary", { name: "メニュー" });

    await expect(within(sidebar).findByText("山田 太郎")).resolves.toBeTruthy();
    expect(within(sidebar).queryByRole("navigation")).toBeNull();
    expect(queryClient.getQueryState(getFindCurrentTenantQueryKey())).toBeUndefined();
  });

  it("ログインした利用者を読めなくても、シェルと画面を使え、下部は空のままにする", async () => {
    server.use(http.get("*/api/v1/current-user", () => problemResponse(500, "サーバー内部エラー")));
    const { queryClient } = await renderRoute("/");

    await expect(screen.findByRole("button", { name: "メニューを開閉する" })).resolves.toBeTruthy();
    await expect
      .poll(() => queryClient.getQueryState(getFindCurrentUserQueryKey())?.status)
      .toBe("error");

    const sidebar = screen.getByRole("complementary", { name: "メニュー" });

    expect(within(sidebar).queryByText("山田 太郎")).toBeNull();
    // 利用者のメニューを開くボタンは出ず、縁のボタンだけが残る。
    expect(
      within(sidebar)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label")),
    ).toStrictEqual(["メニューの幅を切り替える"]);
    expect(within(sidebar).getByRole("link", { name: "メンバー管理" })).toBeTruthy();
  });

  it("選んだテナントを読めないときは、メンバー管理を出さず、エラーはシェルの中の画面に出す", async () => {
    server.use(
      http.get("*/api/v1/current-tenant", () => problemResponse(500, "サーバー内部エラー")),
    );
    await renderRoute("/");

    await expect(screen.findByRole("button", { name: "再試行" })).resolves.toBeTruthy();

    const sidebar = screen.getByRole("complementary", { name: "メニュー" });

    expect(within(sidebar).queryByRole("navigation")).toBeNull();
    await expect(
      within(sidebar).findByRole("button", { name: /山田 太郎/u }),
    ).resolves.toBeTruthy();
  });

  it("操作のあとの再取得が 403 になってテナント名が消えても、シェルとメニューは残す", async () => {
    const memberId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    let isRemoved = false;
    server.use(
      getListTenantMembersMockHandler({
        lockNo: 3,
        items: [{ userId: memberId, role: "MEMBER" }],
        totalItems: 1,
      }),
      http.delete(`*/api/v1/current-tenant/members/${memberId}`, () => {
        isRemoved = true;
        return new HttpResponse(undefined, { status: 204 });
      }),
      http.get("*/api/v1/current-tenant", () =>
        isRemoved ? tenantNotSelected() : HttpResponse.json(tradingTenant),
      ),
    );
    const { user } = await renderRoute("/members");
    const sidebar = await screen.findByRole("complementary", { name: "メニュー" });
    await expect(within(sidebar).findByText("サンプル商事")).resolves.toBeTruthy();

    await user.click(await screen.findByRole("button", { name: `${memberId} の所属を外す` }));

    await expect.poll(() => within(sidebar).queryByText("サンプル商事")).toBeNull();
    expect(within(sidebar).getByRole("link", { name: "メンバー管理" })).toBeTruthy();
    await expect(
      within(sidebar).findByRole("button", { name: /山田 太郎/u }),
    ).resolves.toBeTruthy();
  });
});

describe("ログイン後のアプリシェルのヘッダーのパンくず", () => {
  it("ログインが要る画面の route は、ホームを除いて、staticData の breadcrumb に画面の名前を持つ", () => {
    const { routesById } = createRouter({
      routeTree,
      context: { queryClient: createTestQueryClient() },
    });
    const ids = Object.keys(routesById).filter(
      (id): id is keyof typeof routesById => id in routesById,
    );
    // 子の route の id は親の id で始まるので、ほかの id の接頭辞にならない id が画面の route である。
    const screens = ids.filter(
      (id) => id.startsWith("/_authenticated/") && !ids.some((other) => other.startsWith(`${id}/`)),
    );

    expect(screens).toContain("/_authenticated/_tenant/members");
    expect(
      screens.filter((id) => routesById[id].options.staticData?.breadcrumb === undefined),
    ).toStrictEqual(["/_authenticated/_tenant/"]);
  });

  it.each([
    { locale: "ja", label: "現在位置", app: "デモアプリケーション" },
    { locale: "en", label: "Breadcrumb", app: "Demo application" },
  ] as const)(
    "ホームを $locale で開くと、ヘッダーの「$label」に「$app」だけを現在の画面として出す",
    async ({ locale, label, app }) => {
      await renderRoute("/", { locale });

      const banner = await screen.findByRole("banner");
      const breadcrumb = within(banner).getByRole("navigation", { name: label });

      expect(within(banner).getByRole("separator")).toHaveAttribute("aria-orientation", "vertical");
      expect(within(breadcrumb).getByText(app)).toHaveAttribute("aria-current", "page");
      expect(within(breadcrumb).queryByRole("link")).toBeNull();
    },
  );

  it.each([
    { path: "/members", page: "メンバー管理" },
    { path: "/tenants", page: "テナントを選ぶ" },
  ] as const)(
    "$path を開くと、ヘッダーのパンくずに「デモアプリケーション」のリンクと、現在の画面「$page」を出す",
    async ({ path, page }) => {
      server.use(
        getListTenantMembersMockHandler({ lockNo: 1, items: [], totalItems: 0 }),
        getListMembershipsMockHandler({ items: [] }),
      );
      await renderRoute(path);

      const breadcrumb = within(await screen.findByRole("banner")).getByRole("navigation", {
        name: "現在位置",
      });
      const app = within(breadcrumb).getByRole("link", { name: "デモアプリケーション" });

      expect(app).toHaveAttribute("href", "/");
      expect(app).not.toHaveAttribute("aria-current");
      expect(within(breadcrumb).getByText(page)).toHaveAttribute("aria-current", "page");
    },
  );

  it("画面の読み込みに失敗しても、パンくずに画面の名前を出す", async () => {
    server.use(
      http.get("*/api/v1/current-tenant/members", () => problemResponse(500, "サーバー内部エラー")),
    );
    await renderRoute("/members");

    await expect(screen.findByRole("button", { name: "再試行" })).resolves.toBeTruthy();
    expect(
      within(screen.getByRole("navigation", { name: "現在位置" })).getByText("メンバー管理"),
    ).toHaveAttribute("aria-current", "page");
  });
});

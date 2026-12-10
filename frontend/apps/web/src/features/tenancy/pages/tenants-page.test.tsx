/* @vitest-environment jsdom */

import {
  getListMembershipsMockHandler,
  getSelectTenantMockHandler,
} from "@frontend/api/mocks/tenancy/tenancy.msw";
import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vite-plus/test";

import { server } from "@/testing/msw";
import { problemResponse } from "@/testing/problem-response";
import { renderRoute } from "@/testing/render-route";
import { goodsTenant, tenantNotSelected, tradingTenant } from "@/testing/tenancy";

/** 502 を返すテナントの選択を押す。PUT を受けた回数を返す関数を返す。 */
const selectTenantFailingWith502 = async (): Promise<() => number> => {
  let requests = 0;
  server.use(
    getListMembershipsMockHandler({ items: [tradingTenant] }),
    http.put("*/api/v1/current-tenant", () => {
      requests += 1;
      return new HttpResponse("Bad Gateway", { status: 502 });
    }),
  );
  const { user } = await renderRoute("/tenants");

  await user.click(await screen.findByRole("button", { name: "サンプル商事" }));
  return () => requests;
};

describe("テナントを選ぶ画面", () => {
  it("所属するテナントの名前のボタンを出し、選ぶとそのテナントを送ってから、文書を / で読み直す", async () => {
    const selected: unknown[] = [];
    const assign = vi.fn<(url: string) => void>();
    vi.stubGlobal("location", {
      href: globalThis.location.href,
      origin: globalThis.location.origin,
      assign,
    });
    server.use(
      getListMembershipsMockHandler({ items: [tradingTenant, goodsTenant] }),
      getSelectTenantMockHandler(async ({ request }) => {
        selected.push(await request.json());
      }),
    );
    const { user } = await renderRoute("/tenants");

    await expect(
      screen.findByRole("heading", { level: 1, name: "テナントを選んでください" }),
    ).resolves.toBeTruthy();
    expect(screen.getByRole("button", { name: "サンプル商事" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "サンプル物産" }));

    await expect.poll(() => assign.mock.calls).toStrictEqual([["/"]]);
    expect(selected).toStrictEqual([{ tenantId: goodsTenant.tenantId }]);
  });

  it("所属がないときは、所属を待っていることを伝え、テナントのボタンを出さない", async () => {
    server.use(getListMembershipsMockHandler({ items: [] }));
    const { user } = await renderRoute("/tenants");

    await expect(
      screen.findByRole("heading", { level: 1, name: "所属を待っています" }),
    ).resolves.toBeTruthy();
    expect(screen.getByText(/所属が登録されたあとにこの画面を開き直すと/u)).toBeTruthy();
    expect(within(screen.getByRole("main")).queryByRole("list")).toBeNull();
    await user.click(await screen.findByRole("button", { name: /山田 太郎/u }));
    await expect(screen.findByRole("menuitem", { name: "ログアウト" })).resolves.toBeTruthy();
  });

  it("選べなかったときは、backend の title を出して画面に残る", async () => {
    server.use(
      getListMembershipsMockHandler({ items: [tradingTenant] }),
      http.put("*/api/v1/current-tenant", () =>
        problemResponse(422, "テナントに所属していません", {
          type: "/problems/tenancy/not-tenant-member",
        }),
      ),
    );
    const { router, user } = await renderRoute("/tenants");

    await user.click(await screen.findByRole("button", { name: "サンプル商事" }));

    await expect(screen.findByText("テナントに所属していません")).resolves.toBeTruthy();
    expect(router.state.location.pathname).toBe("/tenants");
  });

  it("401 で有効期限切れの画面へ遷移する間は、失敗の文言を出さない", async () => {
    const assign = vi.fn<(url: string) => void>();
    vi.stubGlobal("location", {
      href: globalThis.location.href,
      origin: globalThis.location.origin,
      assign,
    });
    server.use(
      getListMembershipsMockHandler({ items: [tradingTenant] }),
      http.put("*/api/v1/current-tenant", () => problemResponse(401, "Unauthorized")),
    );
    const { user } = await renderRoute("/tenants");
    const select = await screen.findByRole("button", { name: "サンプル商事" });

    await user.click(select);

    await expect.poll(() => assign.mock.calls).toStrictEqual([["/session-expired"]]);
    // mutation が終わってから、通知が出ていないことを確かめる。
    await waitFor(() => {
      expect(select).toHaveProperty("disabled", false);
    });
    expect(screen.queryByText("Unauthorized")).toBeNull();
    expect(screen.queryByText("テナントを選べませんでした。")).toBeNull();
  });

  it("problem でない失敗では、カタログの文言を出す", async () => {
    await selectTenantFailingWith502();

    await expect(screen.findByText("テナントを選べませんでした。")).resolves.toBeTruthy();
  });

  it("Idempotency-Key のない選択は、502 でも自動で再送しない", async () => {
    const requests = await selectTenantFailingWith502();

    await expect(screen.findByText("テナントを選べませんでした。")).resolves.toBeTruthy();
    expect(requests()).toBe(1);
  });
});

describe("業務の画面のテナント", () => {
  it("選んだテナントの名前を出す", async () => {
    await renderRoute("/", { locale: "en" });

    await expect(screen.findByText("サンプル商事")).resolves.toBeTruthy();
  });

  it("テナントを選ぶ前に業務の画面を開くと、テナントを選ぶ画面へ移る", async () => {
    server.use(
      http.get("*/api/v1/current-tenant", tenantNotSelected),
      getListMembershipsMockHandler({ items: [tradingTenant, goodsTenant] }),
    );
    const { router } = await renderRoute("/members");

    await expect(
      screen.findByRole("heading", { level: 1, name: "テナントを選んでください" }),
    ).resolves.toBeTruthy();
    expect(router.state.location.pathname).toBe("/tenants");
  });

  it("選んだテナントを読めなければ、再試行できる一般のエラーを出す", async () => {
    server.use(
      http.get("*/api/v1/current-tenant", () => problemResponse(500, "サーバー内部エラー")),
    );
    await renderRoute("/");

    await expect(screen.findByRole("button", { name: "再試行" })).resolves.toBeTruthy();
    expect(screen.queryByRole("link", { name: "テナントを選ぶ" })).toBeNull();
  });

  it("業務の API がテナントを選ぶ前の 403 を返したら、backend の title とテナントを選ぶ画面へのリンクを出す", async () => {
    server.use(http.get("*/api/v1/current-tenant/members", tenantNotSelected));
    await renderRoute("/members");

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("テナントが選ばれていません");
    expect(alert.textContent).toContain("テナントを選び直してください");
    expect(screen.getByRole("link", { name: "テナントを選ぶ" }).getAttribute("href")).toBe(
      "/tenants",
    );
    expect(screen.queryByRole("button", { name: "再試行" })).toBeNull();
  });

  it("業務の API が権限不足の 403 を返したら、再試行ではなくホームへのリンクを出す", async () => {
    server.use(
      http.get("*/api/v1/current-tenant/members", () =>
        problemResponse(403, "アクセス権限がありません"),
      ),
    );
    await renderRoute("/members");

    await expect(
      screen.findByRole("heading", { level: 1, name: "権限がありません" }),
    ).resolves.toBeTruthy();
    expect(screen.getByText("このページを表示する権限がありません。")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ホームへ戻る" }).getAttribute("href")).toBe("/");
    expect(screen.queryByRole("button", { name: "再試行" })).toBeNull();
    expect(screen.queryByRole("link", { name: "テナントを選ぶ" })).toBeNull();
  });
});

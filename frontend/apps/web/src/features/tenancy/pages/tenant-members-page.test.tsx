/* @vitest-environment jsdom */

import { getListTenantMembersMockHandler } from "@frontend/api/mocks/tenancy/tenancy.msw";
import type { TenantMembersDetailsResponse } from "@frontend/api/models";
import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vite-plus/test";

import { server } from "@/testing/msw";
import { findFailureNotice } from "@/testing/notice";
import { problemResponse } from "@/testing/problem-response";
import { renderRoute } from "@/testing/render-route";
import { tenantNotSelected } from "@/testing/tenancy";

const adminId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const memberId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const members: TenantMembersDetailsResponse = {
  lockNo: 3,
  items: [
    { userId: adminId, role: "ADMIN" },
    { userId: memberId, role: "MEMBER" },
  ],
};

const memberPath = `*/api/v1/current-tenant/members/${memberId}`;

describe("所属の管理の画面", () => {
  it("選んだテナントの利用者と役割を一覧にし、業務の画面から所属の管理へのリンクを出す", async () => {
    server.use(getListTenantMembersMockHandler(members));
    const { router, user } = await renderRoute("/");

    await user.click(await screen.findByRole("link", { name: "メンバー管理" }));

    await expect(
      screen.findByRole("heading", { level: 1, name: "所属の管理" }),
    ).resolves.toBeTruthy();
    expect(router.state.location.pathname).toBe("/members");
    expect(screen.getByText(adminId)).toBeTruthy();
    expect(screen.getByRole("combobox", { name: `利用者 ${adminId} の役割` })).toHaveProperty(
      "value",
      "ADMIN",
    );
    expect(screen.getByRole("combobox", { name: `利用者 ${memberId} の役割` })).toHaveProperty(
      "value",
      "MEMBER",
    );
  });

  it("役割を選ぶと、一覧で読んだ lockNo と選んだ役割を送り、変更を通知する", async () => {
    const sent: unknown[] = [];
    server.use(
      getListTenantMembersMockHandler(members),
      http.put(memberPath, async ({ request }) => {
        sent.push(await request.json());
        return new HttpResponse(undefined, { status: 204 });
      }),
    );
    const { user } = await renderRoute("/members");

    await user.selectOptions(
      await screen.findByRole("combobox", { name: `利用者 ${memberId} の役割` }),
      "ADMIN",
    );

    await expect(
      screen.findByRole("dialog", { name: "役割を変更しました。" }),
    ).resolves.toBeTruthy();
    expect(sent).toStrictEqual([{ role: "ADMIN", lockNo: 3 }]);
  });

  it("所属を外すと、一覧で読んだ lockNo を query で送り、変更を通知する", async () => {
    const lockNos: (string | null)[] = [];
    server.use(
      getListTenantMembersMockHandler(members),
      http.delete(memberPath, ({ request }) => {
        lockNos.push(new URL(request.url).searchParams.get("lockNo"));
        return new HttpResponse(undefined, { status: 204 });
      }),
    );
    const { user } = await renderRoute("/members");

    await user.click(await screen.findByRole("button", { name: `${memberId} の所属を外す` }));

    await expect(screen.findByRole("dialog", { name: "所属を外しました。" })).resolves.toBeTruthy();
    expect(lockNos).toStrictEqual(["3"]);
  });
});

describe("所属の管理の画面の失敗", () => {
  it("409 は backend の title と競合の説明を出し、自動で再送しない", async () => {
    let requests = 0;
    server.use(
      getListTenantMembersMockHandler(members),
      http.put(memberPath, () => {
        requests += 1;
        return problemResponse(409, "ほかの操作が先に更新しました", {
          type: "/problems/version-conflict",
        });
      }),
    );
    const { user } = await renderRoute("/members");

    await user.selectOptions(
      await screen.findByRole("combobox", { name: `利用者 ${memberId} の役割` }),
      "ADMIN",
    );

    await expect(findFailureNotice("ほかの操作が先に更新しました")).resolves.toBe(
      "最新の一覧を表示しました。もう一度操作してください。",
    );
    expect(requests).toBe(1);
  });

  it("401 で有効期限切れの画面へ遷移する間は、失敗の通知を出さない", async () => {
    const assign = vi.fn<(url: string) => void>();
    vi.stubGlobal("location", {
      href: globalThis.location.href,
      origin: globalThis.location.origin,
      assign,
    });
    server.use(
      getListTenantMembersMockHandler(members),
      http.delete(memberPath, () => problemResponse(401, "Unauthorized")),
    );
    const { user } = await renderRoute("/members");
    const remove = await screen.findByRole("button", { name: `${memberId} の所属を外す` });

    await user.click(remove);

    await expect.poll(() => assign.mock.calls).toStrictEqual([["/session-expired"]]);
    // mutation が終わってから、通知が出ていないことを確かめる。
    await waitFor(() => {
      expect(remove).toHaveProperty("disabled", false);
    });
    expect(screen.queryByText("操作を完了できませんでした")).toBeNull();
  });

  it("すでに所属していない利用者への操作の 404 は、最新の一覧を表示していることを伝える", async () => {
    server.use(
      getListTenantMembersMockHandler(members),
      http.delete(memberPath, () => problemResponse(404, "見つかりません")),
    );
    const { user } = await renderRoute("/members");

    await user.click(await screen.findByRole("button", { name: `${memberId} の所属を外す` }));

    await expect(findFailureNotice("見つかりません")).resolves.toBe(
      "この利用者はすでにテナントに所属していません。最新の一覧を表示しています。",
    );
  });

  it("最後の管理者を下げる操作の 422 は、管理者を残す必要があることを伝え、backend の detail を出さない", async () => {
    server.use(
      getListTenantMembersMockHandler({
        lockNo: 1,
        items: [{ userId: adminId, role: "ADMIN" }],
      }),
      http.put(`*/api/v1/current-tenant/members/${adminId}`, () =>
        problemResponse(422, "テナントには管理者が必要です", {
          type: "/problems/tenancy/last-admin",
          detail: "tenant 1 has no other admin",
        }),
      ),
    );
    const { user } = await renderRoute("/members");

    await user.selectOptions(
      await screen.findByRole("combobox", { name: `利用者 ${adminId} の役割` }),
      "MEMBER",
    );

    await expect(findFailureNotice("テナントには管理者が必要です")).resolves.toBe(
      "ほかの利用者を管理者にしてから操作してください。",
    );
    expect(screen.queryByText(/has no other admin/u)).toBeNull();
  });

  it("problem でない失敗では、一般の文言を出す", async () => {
    server.use(
      getListTenantMembersMockHandler(members),
      http.delete(memberPath, () => new HttpResponse("Bad Gateway", { status: 502 })),
    );
    const { user } = await renderRoute("/members");

    await user.click(await screen.findByRole("button", { name: `${memberId} の所属を外す` }));

    await expect(findFailureNotice("操作を完了できませんでした")).resolves.toBe(
      "時間をおいてもう一度お試しください。",
    );
  });

  it("成功の通知は時間がたつと閉じ、失敗の通知は時間がたっても残り、次の操作を始めても消えない", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    server.use(
      getListTenantMembersMockHandler(members),
      http.delete(memberPath, () => problemResponse(404, "見つかりません")),
      http.put(memberPath, () => new HttpResponse(undefined, { status: 204 })),
    );
    const { user } = await renderRoute("/members");

    await user.click(await screen.findByRole("button", { name: `${memberId} の所属を外す` }));
    await findFailureNotice("見つかりません");
    await user.selectOptions(
      screen.getByRole("combobox", { name: `利用者 ${memberId} の役割` }),
      "ADMIN",
    );
    await expect(
      screen.findByRole("dialog", { name: "役割を変更しました。" }),
    ).resolves.toBeTruthy();

    // Base UI の既定（5000 ms）より十分に長く進め、失敗の通知に時間の上限がないことを確かめる。
    await vi.advanceTimersByTimeAsync(60_000);

    await expect
      .poll(() => screen.queryByRole("dialog", { name: "役割を変更しました。" }))
      .toBeNull();
    await expect(findFailureNotice("見つかりません")).resolves.toBeTruthy();
  });

  it("管理者でない利用者の 403 は、権限がない画面を出す", async () => {
    server.use(
      http.get("*/api/v1/current-tenant/members", () =>
        problemResponse(403, "アクセス権限がありません"),
      ),
    );
    await renderRoute("/members");

    await expect(
      screen.findByRole("heading", { level: 1, name: "権限がありません" }),
    ).resolves.toBeTruthy();
    expect(screen.queryByRole("button", { name: "再試行" })).toBeNull();
  });

  it("一覧を読めない 403 以外の失敗は、再試行できる一般のエラーを出す", async () => {
    server.use(
      http.get("*/api/v1/current-tenant/members", () => problemResponse(500, "サーバー内部エラー")),
    );
    await renderRoute("/members");

    await expect(screen.findByRole("button", { name: "再試行" })).resolves.toBeTruthy();
    expect(screen.queryByText("権限がありません")).toBeNull();
  });

  it("テナントを選んでいない 403 は、テナントを選び直す画面へ案内する", async () => {
    server.use(http.get("*/api/v1/current-tenant/members", () => tenantNotSelected()));
    await renderRoute("/members");

    await expect(screen.findByRole("link", { name: "テナントを選ぶ" })).resolves.toBeTruthy();
    expect(screen.queryByText("権限がありません")).toBeNull();
  });

  it("自分の役割を下げた後の一覧の再取得が 403 になったら、操作を残さず権限がない画面を出す", async () => {
    let reads = 0;
    server.use(
      http.get("*/api/v1/current-tenant/members", () => {
        reads += 1;
        return reads === 1
          ? HttpResponse.json(members)
          : problemResponse(403, "アクセス権限がありません");
      }),
      http.put(
        `*/api/v1/current-tenant/members/${adminId}`,
        () => new HttpResponse(undefined, { status: 204 }),
      ),
    );
    const { user } = await renderRoute("/members");

    await user.selectOptions(
      await screen.findByRole("combobox", { name: `利用者 ${adminId} の役割` }),
      "MEMBER",
    );

    await expect(
      screen.findByRole("heading", { level: 1, name: "権限がありません" }),
    ).resolves.toBeTruthy();
    expect(screen.queryByRole("button", { name: "再試行" })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});

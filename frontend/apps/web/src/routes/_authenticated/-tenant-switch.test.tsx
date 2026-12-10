/* @vitest-environment jsdom */

import { getListMembershipsQueryKey } from "@frontend/api/endpoints/tenancy/tenancy";
import { expectedTenantHeader } from "@frontend/api/expected-tenant";
import {
  getListMembershipsMockHandler,
  getSelectTenantMockHandler,
} from "@frontend/api/mocks/tenancy/tenancy.msw";
import { tenantChangedPath } from "@frontend/api/tenant-change-redirect";
import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vite-plus/test";
import type { Mock } from "vite-plus/test";

import { createGate } from "@/testing/gate";
import { server } from "@/testing/msw";
import { expectNoNoticeAfterMutations, findFailureNotice } from "@/testing/notice";
import { problemResponse } from "@/testing/problem-response";
import { renderRoute } from "@/testing/render-route";
import { goodsTenant, tradingTenant } from "@/testing/tenancy";

// 文書を読み直す遷移を記録する。apiFetch が送信先の origin を比べるので、href と origin は jsdom の値を残す。
const stubDocumentNavigation = (): Mock<(url: string) => void> => {
  const assign = vi.fn<(url: string) => void>();
  vi.stubGlobal("location", {
    href: globalThis.location.href,
    origin: globalThis.location.origin,
    assign,
  });
  return assign;
};

/** backend と同じ、画面のテナントと選択中のテナントが違う 403。 */
const tenantMismatch = (): Response =>
  problemResponse(403, "画面のテナントが切り替わっています", {
    type: "/problems/tenant-mismatch",
  });

const openTenantMenu = async (user: UserEvent): Promise<HTMLElement> => {
  const sidebar = await screen.findByRole("complementary", { name: "メニュー" });
  await user.click(await within(sidebar).findByRole("button", { name: "サンプル商事" }));
  return screen.findByRole("group", { name: "テナントを切り替える" });
};

// 上部のメニューでサンプル物産を選び、メニューが閉じた後のサイドバーのメンバー管理のリンクを返す。
const selectGoodsTenant = async (user: UserEvent): Promise<HTMLElement> => {
  await user.click(
    within(await openTenantMenu(user)).getByRole("menuitem", { name: "サンプル物産" }),
  );
  return within(screen.getByRole("complementary", { name: "メニュー" })).getByRole("link", {
    name: "メンバー管理",
  });
};

// 選んだテナントの ID を selected に溜める。切り替えた後の選んだテナントの読み取りは、この文書が添える前のテナントの ID と食い違う 403 にし、受けた回数を数える。
const serveSwitch = (): { selected: unknown[]; readsAfterSwitch: () => number } => {
  const selected: unknown[] = [];
  let isSwitched = false;
  let readsAfterSwitch = 0;
  server.use(
    getSelectTenantMockHandler(async ({ request }) => {
      selected.push(await request.json());
      isSwitched = true;
    }),
    http.get("*/api/v1/current-tenant", () => {
      if (!isSwitched) {
        return HttpResponse.json(tradingTenant);
      }
      readsAfterSwitch += 1;
      return tenantMismatch();
    }),
  );
  return { selected, readsAfterSwitch: () => readsAfterSwitch };
};

// 別のタブが切り替えるまでは tradingTenant、切り替えた後は goodsTenant を、選んだテナントとして返す。
// メンバーの一覧の要求が添えたテナントの ID を溜める。
const serveSwitchInAnotherTab = (): {
  switchTenant: () => void;
  sentTenantIds: (string | null)[];
} => {
  let isSwitched = false;
  const sentTenantIds: (string | null)[] = [];
  server.use(
    http.get("*/api/v1/current-tenant", () =>
      HttpResponse.json(isSwitched ? goodsTenant : tradingTenant),
    ),
    http.get("*/api/v1/current-tenant/members", ({ request }) => {
      sentTenantIds.push(request.headers.get(expectedTenantHeader));
      return HttpResponse.json({ lockNo: 1, items: [] });
    }),
  );
  return {
    switchTenant: () => {
      isSwitched = true;
    },
    sentTenantIds,
  };
};

// テナントの選択を release まで返さない。選択を受けた後のメンバーの一覧は、この文書が添える前のテナントの ID と食い違う 403 にし、受けた回数を数える。
const serveSlowSwitch = (): { release: () => void; membersRequests: () => number } => {
  const selection = createGate();
  let isSwitched = false;
  let membersRequests = 0;
  server.use(
    http.put("*/api/v1/current-tenant", async () => {
      isSwitched = true;
      await selection.promise;
      return new HttpResponse(undefined, { status: 204 });
    }),
    http.get("*/api/v1/current-tenant/members", () => {
      membersRequests += 1;
      return isSwitched ? tenantMismatch() : HttpResponse.json({ lockNo: 1, items: [] });
    }),
  );
  return { release: selection.release, membersRequests: () => membersRequests };
};

describe("サイドバーのテナントの切り替え", () => {
  it("上部のテナント名を押すとほかの所属のテナントを並べ、選ぶとそのテナントを送り、古い画面を取り直さずに文書を / で読み直す", async () => {
    const assign = stubDocumentNavigation();
    const { selected, readsAfterSwitch } = serveSwitch();
    const { user } = await renderRoute("/");

    const group = await openTenantMenu(user);

    expect(
      within(group)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toStrictEqual(["サンプル物産"]);

    await user.click(within(group).getByRole("menuitem", { name: "サンプル物産" }));

    await expect.poll(() => assign.mock.calls).toStrictEqual([["/"]]);
    expect(selected).toStrictEqual([{ tenantId: goodsTenant.tenantId }]);
    expect(readsAfterSwitch()).toBe(0);
  });

  it("切り替えられなかったときは、サーバーの内部の見出しを出さずに一般の見出しと説明を通知し、自動で再送しない", async () => {
    const assign = stubDocumentNavigation();
    let requests = 0;
    server.use(
      http.put("*/api/v1/current-tenant", () => {
        requests += 1;
        return problemResponse(503, "サービスを一時的に利用できません");
      }),
    );
    const { user } = await renderRoute("/");

    await user.click(
      within(await openTenantMenu(user)).getByRole("menuitem", { name: "サンプル物産" }),
    );

    await expect(findFailureNotice("操作を完了できませんでした")).resolves.toBe(
      "時間をおいてもう一度お試しください。",
    );
    expect(screen.queryByText("サービスを一時的に利用できません")).toBeNull();
    expect(requests).toBe(1);
    expect(assign).not.toHaveBeenCalled();
  });

  it("切り替えている間に、メニューが閉じてポインタの下に来たリンクの先読みが不一致の 403 になっても、テナントが切り替わった画面へ移らず、文書を / で読み直す", async () => {
    const assign = stubDocumentNavigation();
    const { release, membersRequests } = serveSlowSwitch();
    const { user } = await renderRoute("/");
    const membersLink = await selectGoodsTenant(user);

    await user.hover(membersLink);
    await expect.poll(membersRequests).toBe(1);
    release();

    await expect.poll(() => assign.mock.calls).toStrictEqual([["/"]]);
  });

  it("切り替えが成功した後に、リンクの先読みが不一致の 403 になっても、テナントが切り替わった画面へ移らない", async () => {
    const assign = stubDocumentNavigation();
    const { release, membersRequests } = serveSlowSwitch();
    const { user } = await renderRoute("/");
    const membersLink = await selectGoodsTenant(user);
    release();
    await expect.poll(() => assign.mock.calls).toStrictEqual([["/"]]);

    await user.hover(membersLink);

    await expect.poll(membersRequests).toBe(1);
    expect(assign.mock.calls).toStrictEqual([["/"]]);
  });

  it("切り替えている間にメニューのある画面を離れても、切り替えが成功したら文書を / で読み直す", async () => {
    const assign = stubDocumentNavigation();
    const { release } = serveSlowSwitch();
    const { router, user } = await renderRoute("/");
    await selectGoodsTenant(user);

    // アプリシェルの外の画面へ移り、テナントを切り替えるメニューを外す。
    await router.navigate({ to: "/logged-out" });
    expect(screen.queryByRole("complementary", { name: "メニュー" })).toBeNull();
    release();

    await expect.poll(() => assign.mock.calls).toStrictEqual([["/"]]);
  });

  it("切り替え先のテナントがないときは、テナント名だけを出し、メニューを開くボタンを出さない", async () => {
    server.use(getListMembershipsMockHandler({ items: [tradingTenant] }));
    const { queryClient } = await renderRoute("/");
    const sidebar = await screen.findByRole("complementary", { name: "メニュー" });

    await expect
      .poll(() => queryClient.getQueryState(getListMembershipsQueryKey())?.status)
      .toBe("success");

    expect(within(sidebar).getByText("サンプル商事")).toBeTruthy();
    expect(within(sidebar).queryByRole("button", { name: "サンプル商事" })).toBeNull();
  });
});

describe("別のタブでテナントが切り替わった後の古い画面", () => {
  it("前面に戻ったタブのサイドバーが切り替え後のテナントを読んでも、API の要求には、この文書が最初に読んだテナントの ID を添える", async () => {
    const { switchTenant, sentTenantIds } = serveSwitchInAnotherTab();
    const { user } = await renderRoute("/");
    const sidebar = await screen.findByRole("complementary", { name: "メニュー" });
    await expect(within(sidebar).findByText("サンプル商事")).resolves.toBeTruthy();

    // 別のタブが切り替えた後に、このタブが前面に戻り、古い query を取り直す。
    switchTenant();
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    await expect(within(sidebar).findByText("サンプル物産")).resolves.toBeTruthy();
    await user.click(within(sidebar).getByRole("link", { name: "メンバー管理" }));

    await expect.poll(() => sentTenantIds).toStrictEqual([tradingTenant.tenantId]);
  });

  it("業務の API が不一致の 403 を返したら、テナントが切り替わった画面へ移り、権限がないとは伝えない", async () => {
    const assign = stubDocumentNavigation();
    server.use(http.get("*/api/v1/current-tenant/members", tenantMismatch));
    await renderRoute("/members");

    await expect.poll(() => assign.mock.calls).toStrictEqual([[tenantChangedPath]]);
    // 移るまでのあいだは、シェルの中に、移った先の画面と同じく、切り替わったことと文書を読み直すリンクを出す。
    const main = await screen.findByRole("main");
    await expect(
      within(main).findByRole("heading", {
        level: 1,
        name: "別のタブでテナントが切り替わりました",
      }),
    ).resolves.toBeTruthy();
    expect(
      within(main).getByText(/^この画面は前のテナントのままなので、操作を止めました。/u),
    ).toBeTruthy();
    expect(
      within(main).getByRole("link", { name: "トップページを開き直す" }).getAttribute("href"),
    ).toBe("/");
    expect(screen.queryByRole("heading", { name: "権限がありません" })).toBeNull();
    expect(screen.queryByRole("button", { name: "再試行" })).toBeNull();
  });

  it("所属の管理の更新が不一致の 403 になったら、失敗を通知せずに、テナントが切り替わった画面へ 1 回だけ移る", async () => {
    const assign = stubDocumentNavigation();
    const memberId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    let isSwitched = false;
    server.use(
      http.get("*/api/v1/current-tenant/members", () =>
        isSwitched
          ? tenantMismatch()
          : HttpResponse.json({ lockNo: 1, items: [{ userId: memberId, role: "MEMBER" }] }),
      ),
      http.delete(`*/api/v1/current-tenant/members/${memberId}`, tenantMismatch),
    );
    const { user, queryClient } = await renderRoute("/members");
    const remove = await screen.findByRole("button", { name: `${memberId} の所属を外す` });

    // 更新の後の全無効化の再取得も、同じ不一致の 403 になる。
    isSwitched = true;
    await user.click(remove);

    await expect.poll(() => assign.mock.calls).toStrictEqual([[tenantChangedPath]]);
    await expectNoNoticeAfterMutations(queryClient);
  });
});

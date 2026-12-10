/* @vitest-environment jsdom */

import type { TenantMembersDetailsResponse } from "@frontend/api/models";
import { isInaccessible, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vite-plus/test";

import { createGate } from "@/testing/gate";
import { server } from "@/testing/msw";
import { findSuccessNotice } from "@/testing/notice";
import { renderRoute } from "@/testing/render-route";

const userIdOf = (index: number): string =>
  `aaaaaaaa-aaaa-4aaa-8aaa-${String(index).padStart(12, "0")}`;

// 21 人の所属。1 ページ目は 20 人、2 ページ目は 21 人目だけになる。
const firstPageUser = userIdOf(0);
const secondPageUser = userIdOf(20);

const pageOf = (page: number, lockNo: number): TenantMembersDetailsResponse => ({
  lockNo,
  items: (page === 1 ? [...Array.from({ length: 20 }).keys()] : [20]).map((index) => ({
    userId: userIdOf(index),
    role: "MEMBER",
  })),
  totalItems: 21,
});

const pageParam = (request: Request): number =>
  Number(new URL(request.url).searchParams.get("page"));

describe("所属の管理の画面のページ", () => {
  it("一覧の要求に、URL の page と 1 ページの件数の 20 を添える", async () => {
    const sent: Record<string, string>[] = [];
    server.use(
      http.get("*/api/v1/current-tenant/members", ({ request }) => {
        sent.push(Object.fromEntries(new URL(request.url).searchParams));
        return HttpResponse.json(pageOf(2, 3));
      }),
    );
    await renderRoute("/members?page=2");

    await expect(screen.findByText(secondPageUser)).resolves.toBeTruthy();
    expect(sent).toContainEqual({ page: "2", limit: "20" });
  });

  it.each(["0", "abc", "1.5", "2147483648"])(
    "/members?page=%s は 1 から数える int32 のページの番号でないので、1 ページ目を要求し、URL から page を外す",
    async (page) => {
      const sent: Record<string, string>[] = [];
      server.use(
        http.get("*/api/v1/current-tenant/members", ({ request }) => {
          sent.push(Object.fromEntries(new URL(request.url).searchParams));
          return HttpResponse.json(pageOf(1, 3));
        }),
      );
      const { router } = await renderRoute(`/members?page=${page}`);

      await expect(screen.findByText(firstPageUser)).resolves.toBeTruthy();
      expect(sent).toStrictEqual([{ page: "1", limit: "20" }]);
      expect(router.state.location.href).toBe("/members");
    },
  );

  it("int32 の上限の 2147483647 は、ページの番号として使う", async () => {
    const sent: Record<string, string>[] = [];
    server.use(
      http.get("*/api/v1/current-tenant/members", ({ request }) => {
        sent.push(Object.fromEntries(new URL(request.url).searchParams));
        return HttpResponse.json({ lockNo: 3, items: [], totalItems: 21 });
      }),
    );
    const { router } = await renderRoute("/members?page=2147483647");

    await expect(screen.findByRole("button", { name: "最初のページ" })).resolves.toBeTruthy();
    expect(sent).toContainEqual({ page: "2147483647", limit: "20" });
    expect(router.state.location.href).toBe("/members?page=2147483647");
  });

  it("次のページへ移ると URL の page が変わり、そのページの行と位置を出す。最初のページへ戻ると URL から page を外す", async () => {
    server.use(
      http.get("*/api/v1/current-tenant/members", ({ request }) =>
        HttpResponse.json(pageOf(pageParam(request), 3)),
      ),
    );
    const { router, user } = await renderRoute("/members");
    expect(screen.getByText("1 / 2 ページ")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "次のページ" }));
    await expect(screen.findByText(secondPageUser)).resolves.toBeTruthy();
    expect(router.state.location.href).toBe("/members?page=2");

    await user.click(screen.getByRole("button", { name: "最初のページ" }));
    await expect(screen.findByText(firstPageUser)).resolves.toBeTruthy();
    expect(router.state.location.href).toBe("/members");
  });

  it("ページを移った後の役割の変更と所属の取り外しは、そのページで最後に読んだ lockNo を送る", async () => {
    let lockNo = 3;
    const sent: unknown[] = [];
    const memberPath = `*/api/v1/current-tenant/members/${secondPageUser}`;
    server.use(
      http.get("*/api/v1/current-tenant/members", ({ request }) =>
        HttpResponse.json(pageOf(pageParam(request), lockNo)),
      ),
      http.put(memberPath, async ({ request }) => {
        sent.push(await request.json());
        lockNo += 1;
        return new HttpResponse(undefined, { status: 204 });
      }),
      http.delete(memberPath, ({ request }) => {
        sent.push(new URL(request.url).searchParams.get("lockNo"));
        return new HttpResponse(undefined, { status: 204 });
      }),
    );
    const { user } = await renderRoute("/members?page=2");

    await user.selectOptions(
      await screen.findByRole("combobox", { name: `利用者 ${secondPageUser} の役割` }),
      "ADMIN",
    );
    await findSuccessNotice("役割を変更しました。");
    await user.click(screen.getByRole("button", { name: `${secondPageUser} の所属を外す` }));

    await expect(findSuccessNotice("所属を外しました。")).resolves.toBeTruthy();
    expect(sent).toStrictEqual([{ role: "ADMIN", lockNo: 3 }, "4"]);
  });

  it("次のページを読み終えるまで、前のページの行を出したままにする", async () => {
    const gate = createGate();
    server.use(
      http.get("*/api/v1/current-tenant/members", async ({ request }) => {
        if (pageParam(request) === 2) {
          await gate.promise;
        }
        return HttpResponse.json(pageOf(pageParam(request), 3));
      }),
    );
    // router の pendingMs（既定は 1 秒）を過ぎると RoutePending に替わるので、テストでは過ぎないようにする。
    const { user } = await renderRoute("/members", { defaultPendingMs: 60_000 });

    await user.click(screen.getByRole("button", { name: "次のページ" }));
    expect(isInaccessible(screen.getByText(firstPageUser))).toBeFalsy();
    gate.release();

    await expect(screen.findByText(secondPageUser)).resolves.toBeTruthy();
    expect(screen.queryByText(firstPageUser)).toBeNull();
  });
});

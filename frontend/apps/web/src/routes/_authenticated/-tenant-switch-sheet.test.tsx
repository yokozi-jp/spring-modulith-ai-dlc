/* @vitest-environment jsdom */

import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vite-plus/test";

import { server } from "@/testing/msw";
import { findFailureNotice } from "@/testing/notice";
import { problemResponse } from "@/testing/problem-response";
import { renderRoute } from "@/testing/render-route";

const memberId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

// 狭い画面として答え、サイドバーを modal のシートにする。
const stubNarrowScreen = (): void => {
  vi.stubGlobal("matchMedia", (media: string) =>
    Object.assign(new EventTarget(), { matches: true, media }),
  );
};

// 所属を外す操作を 404 で、テナントの選択を 502 で失敗させる。
const serveFailures = (): void => {
  server.use(
    http.get("*/api/v1/current-tenant/members", () =>
      HttpResponse.json({ lockNo: 1, items: [{ userId: memberId, role: "MEMBER" }] }),
    ),
    http.delete(`*/api/v1/current-tenant/members/${memberId}`, () =>
      problemResponse(404, "見つかりません"),
    ),
    http.put("*/api/v1/current-tenant", () => new HttpResponse("Bad Gateway", { status: 502 })),
  );
};

// シートを開き、上部のメニューでサンプル物産を選ぶ。
const selectGoodsTenantInSheet = async (user: UserEvent): Promise<void> => {
  await user.click(screen.getByRole("button", { name: "メニューを開閉する" }));
  const sheet = await screen.findByRole("dialog", { name: "メニュー" });
  await user.click(await within(sheet).findByRole("button", { name: "サンプル商事" }));
  await user.click(
    within(await screen.findByRole("group", { name: "テナントを切り替える" })).getByRole(
      "menuitem",
      { name: "サンプル物産" },
    ),
  );
};

describe("狭い画面のサイドバーのテナントの切り替え", () => {
  it("失敗の通知が残ったままシートでテナントを選んで失敗したら、シートを閉じ、どちらの失敗も読み上げの対象に残す", async () => {
    stubNarrowScreen();
    serveFailures();
    const { user } = await renderRoute("/members");
    await user.click(await screen.findByRole("button", { name: `${memberId} の所属を外す` }));
    await findFailureNotice("見つかりません");

    await selectGoodsTenantInSheet(user);

    await findFailureNotice("操作を完了できませんでした");
    // modal のシートは、開いた時点にあった読み上げの写しを、閉じるまで aria-hidden にする。
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    expect(screen.queryByRole("dialog", { name: "メニュー" })).toBeNull();
  });
});

/* @vitest-environment jsdom */

import { getListMembershipsMockHandler } from "@frontend/api/mocks/tenancy/tenancy.msw";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { server } from "@/testing/msw";
import { renderRoute } from "@/testing/render-route";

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

  it("テナントを選ぶ画面では、テナント名とメンバー管理を出さず、ログインした利用者だけを出す", async () => {
    server.use(getListMembershipsMockHandler({ items: [] }));
    await renderRoute("/tenants");

    const sidebar = await screen.findByRole("complementary", { name: "メニュー" });

    await expect(within(sidebar).findByText("山田 太郎")).resolves.toBeTruthy();
    expect(within(sidebar).queryByText("サンプル商事")).toBeNull();
    expect(within(sidebar).queryByRole("navigation")).toBeNull();
  });
});

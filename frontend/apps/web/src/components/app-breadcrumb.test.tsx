/* @vitest-environment jsdom */

import { createRootRoute, createRoute, Outlet } from "@tanstack/react-router";
import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";

import { renderRouter } from "@/testing/render-route";

import { AppBreadcrumb } from "./app-breadcrumb";

/** 名前を持つ 3 段の route（/app、/app/tenant、/app/tenant/members）の router で、path を描画する。 */
const prepareBreadcrumb = async (path: string): Promise<UserEvent> => {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <AppBreadcrumb />
        <Outlet />
      </>
    ),
  });
  const appRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "app",
    staticData: { breadcrumb: "title" },
  });
  const tenantRoute = createRoute({
    getParentRoute: () => appRoute,
    path: "tenant",
    staticData: { breadcrumb: "tenancy.chooseTenant" },
  });
  const membersRoute = createRoute({
    getParentRoute: () => tenantRoute,
    path: "members",
    staticData: { breadcrumb: "tenancy.manageMembers" },
  });
  const tenantTree = tenantRoute.addChildren([membersRoute]);
  const appTree = appRoute.addChildren([tenantTree]);
  const { user } = await renderRouter(rootRoute.addChildren([appTree]), path);
  return user;
};

const membersPath = "/app/tenant/members";

describe("AppBreadcrumb", () => {
  it("上位の画面のリンクを木の上から順に出し、aria-current を付けた現在の画面を最後に出す", async () => {
    await prepareBreadcrumb(membersPath);

    const breadcrumb = await screen.findByRole("navigation", { name: "現在位置" });

    const links = within(breadcrumb).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toStrictEqual([
      ["デモアプリケーション", "/app"],
      ["テナントを選ぶ", "/app/tenant"],
    ]);
    expect(links.map((link) => link.getAttribute("aria-current"))).toStrictEqual([null, null]);
    expect(within(breadcrumb).getByText("メンバー管理")).toHaveAttribute("aria-current", "page");
  });

  // jsdom は layout を計算しないので、hidden の class が付かないことを、画面の幅によらず出ることの代わりに確かめる。
  it("狭い画面でも、上位の項目と区切りを隠さず、すべての項目を出す", async () => {
    await prepareBreadcrumb(membersPath);

    const breadcrumb = await screen.findByRole("navigation", { name: "現在位置" });
    const items = within(breadcrumb).getAllByRole("listitem");
    const separators = within(breadcrumb).getAllByRole("presentation", { hidden: true });

    expect(items.map((item) => item.textContent)).toStrictEqual([
      "デモアプリケーション",
      "テナントを選ぶ",
      "メンバー管理",
    ]);
    expect(separators).toHaveLength(2);
    for (const element of [...items, ...separators]) {
      expect(element.classList.contains("hidden")).toBeFalsy();
    }
  });

  it("上位の画面のリンクを押すと、その画面へ移り、その画面までの項目を出す", async () => {
    const user = await prepareBreadcrumb(membersPath);

    await user.click(await screen.findByRole("link", { name: "テナントを選ぶ" }));

    const breadcrumb = screen.getByRole("navigation", { name: "現在位置" });

    const current = await within(breadcrumb).findByText("テナントを選ぶ");
    const linkNames = within(breadcrumb)
      .getAllByRole("link")
      .map((link) => link.textContent);

    expect(current).toHaveAttribute("aria-current", "page");
    expect(linkNames).toStrictEqual(["デモアプリケーション"]);
    expect(within(breadcrumb).queryByText("メンバー管理")).toBeNull();
  });
});

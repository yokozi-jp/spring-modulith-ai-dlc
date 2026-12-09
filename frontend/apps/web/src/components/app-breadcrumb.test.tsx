/* @vitest-environment jsdom */

import { createRootRoute, createRoute, Outlet } from "@tanstack/react-router";
import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { describe, expect, it } from "vite-plus/test";

import { renderRouter } from "@/testing/render-route";

import { AppBreadcrumb } from "./app-breadcrumb";

/** 名前を持つ親子の route（/home と /home/members）の router で、path を描画する。 */
const prepareBreadcrumb = async (path: string): Promise<UserEvent> => {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <AppBreadcrumb />
        <Outlet />
      </>
    ),
  });
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "home",
    staticData: { breadcrumb: "title" },
  });
  const membersRoute = createRoute({
    getParentRoute: () => homeRoute,
    path: "members",
    staticData: { breadcrumb: "tenancy.manageMembers" },
  });
  const { user } = await renderRouter(
    rootRoute.addChildren([homeRoute.addChildren([membersRoute])]),
    path,
  );
  return user;
};

describe("AppBreadcrumb", () => {
  it("上位の画面へのリンクと、aria-current を付けた現在の画面を出す", async () => {
    await prepareBreadcrumb("/home/members");

    const breadcrumb = await screen.findByRole("navigation", { name: "現在位置" });

    const homeLink = within(breadcrumb).getByRole("link", { name: "デモアプリケーション" });
    expect(homeLink).toHaveAttribute("href", "/home");
    expect(homeLink).not.toHaveAttribute("aria-current");
    expect(within(breadcrumb).getByText("メンバー管理")).toHaveAttribute("aria-current", "page");
  });

  // jsdom は layout を計算しないので、hidden と md: の class の組を、画面の幅ごとの見え方の代わりに確かめる。
  it("狭い画面では、上位の項目と区切りを隠し、現在の画面だけを出す", async () => {
    await prepareBreadcrumb("/home/members");

    const breadcrumb = await screen.findByRole("navigation", { name: "現在位置" });
    const items = within(breadcrumb)
      .getAllByRole("listitem")
      .map((item) => ({
        text: item.textContent,
        isShownBelowMd: !item.classList.contains("hidden"),
        isShownFromMd:
          !item.classList.contains("hidden") || item.classList.contains("md:inline-flex"),
      }));

    expect(items).toStrictEqual([
      { text: "デモアプリケーション", isShownBelowMd: false, isShownFromMd: true },
      { text: "メンバー管理", isShownBelowMd: true, isShownFromMd: true },
    ]);
    expect(within(breadcrumb).getByRole("presentation", { hidden: true })).toHaveClass(
      "hidden",
      "md:block",
    );
  });

  it("上位の画面のリンクを押すと、その画面へ移り、その画面を現在の画面として出す", async () => {
    const user = await prepareBreadcrumb("/home/members");

    await user.click(await screen.findByRole("link", { name: "デモアプリケーション" }));

    const breadcrumb = screen.getByRole("navigation", { name: "現在位置" });

    await expect(within(breadcrumb).findByText("デモアプリケーション")).resolves.toBeTruthy();
    expect(within(breadcrumb).getByText("デモアプリケーション")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(breadcrumb).queryByRole("link")).toBeNull();
    expect(within(breadcrumb).queryByText("メンバー管理")).toBeNull();
  });
});

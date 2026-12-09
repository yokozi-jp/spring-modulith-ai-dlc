/* @vitest-environment jsdom */

import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { UserEvent } from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { describe, expect, it, vi } from "vite-plus/test";

import { i18n } from "@/i18n";

import { AppBreadcrumb } from "./app-breadcrumb";

/** 名前を持つ親子の route（/home と /home/members）と、名前を持たない route（/plain）の router で、path を描画する。 */
const prepareBreadcrumb = async (path: string): Promise<UserEvent> => {
  await i18n.changeLanguage("ja");
  // jsdom は scrollTo を実装していない（遷移のたびに router が呼ぶ）。
  vi.spyOn(globalThis, "scrollTo").mockReturnValue();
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
    staticData: { breadcrumb: "nav.home" },
  });
  const membersRoute = createRoute({
    getParentRoute: () => homeRoute,
    path: "members",
    staticData: { breadcrumb: "tenancy.manageMembers" },
  });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
    routeTree: rootRoute.addChildren([
      homeRoute.addChildren([membersRoute]),
      createRoute({
        getParentRoute: () => rootRoute,
        path: "plain",
        component: () => <p>名前のない画面</p>,
      }),
    ]),
  });
  await router.load();
  const user = userEvent.setup();
  render(
    <I18nextProvider i18n={i18n}>
      <RouterProvider router={router} />
    </I18nextProvider>,
  );
  return user;
};

describe("AppBreadcrumb", () => {
  it("縦線と、上位の画面へのリンクと、aria-current を付けた現在の画面を出す", async () => {
    await prepareBreadcrumb("/home/members");

    const breadcrumb = await screen.findByRole("navigation", { name: "現在位置" });

    expect(screen.getByRole("separator")).toHaveAttribute("aria-orientation", "vertical");
    const homeLink = within(breadcrumb).getByRole("link", { name: "ホーム" });
    expect(homeLink).toHaveAttribute("href", "/home");
    expect(homeLink).not.toHaveAttribute("aria-current");
    expect(within(breadcrumb).getByText("メンバー管理")).toHaveAttribute("aria-current", "page");
  });

  // jsdom は media query で layout を変えないので、狭い画面で隠す class を確かめる。
  it("狭い画面では、上位の項目と区切りを隠し、現在の画面だけを出す", async () => {
    await prepareBreadcrumb("/home/members");

    const breadcrumb = await screen.findByRole("navigation", { name: "現在位置" });
    const items = within(breadcrumb)
      .getAllByRole("listitem")
      .map((item) => ({ text: item.textContent, isHidden: item.classList.contains("hidden") }));

    expect(items).toStrictEqual([
      { text: "ホーム", isHidden: true },
      { text: "メンバー管理", isHidden: false },
    ]);
    expect(within(breadcrumb).getByRole("presentation", { hidden: true })).toHaveClass("hidden");
  });

  it("上位の画面のリンクを押すと、その画面へ移り、その画面を現在の画面として出す", async () => {
    const user = await prepareBreadcrumb("/home/members");

    await user.click(await screen.findByRole("link", { name: "ホーム" }));

    const breadcrumb = screen.getByRole("navigation", { name: "現在位置" });

    await expect(within(breadcrumb).findByText("ホーム")).resolves.toBeTruthy();
    expect(within(breadcrumb).getByText("ホーム")).toHaveAttribute("aria-current", "page");
    expect(within(breadcrumb).queryByRole("link")).toBeNull();
    expect(within(breadcrumb).queryByText("メンバー管理")).toBeNull();
  });

  it("名前を持つ route がなければ、パンくずも区切りの線も出さない", async () => {
    await prepareBreadcrumb("/plain");

    await expect(screen.findByText("名前のない画面")).resolves.toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("separator")).toBeNull();
  });
});

/* @vitest-environment jsdom */

import { getListTenantMembersMockHandler } from "@frontend/api/mocks/tenancy/tenancy.msw";
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { server } from "@/testing/msw";
import { renderRoute } from "@/testing/render-route";

describe("ホームの画面", () => {
  it("アプリシェルの中にホームの画面を出す", async () => {
    await renderRoute("/", { locale: "en" });

    const banner = await screen.findByRole("banner");
    expect(banner.textContent).toContain("Demo application");
    expect(screen.getByRole("main").contains(screen.getByRole("heading", { level: 1 }))).toBe(true);
  });

  it("言語を title と lang に反映し、ドキュメントへのリンクを出す", async () => {
    await renderRoute("/", { locale: "en" });

    const link = await screen.findByRole("link", { name: "Read the documentation" });
    expect(link.getAttribute("href")).toBe(
      "https://github.com/yokozi-jp/spring-modulith-ai-dlc/blob/main/docs/index.md",
    );
    await waitFor(() => {
      expect(document.title).toBe("Demo application");
    });
    expect(document.documentElement.lang).toBe("en");
  });

  it("保存した戻り先があれば、その画面へ移し、1 回で消す", async () => {
    server.use(getListTenantMembersMockHandler());
    globalThis.sessionStorage.setItem("auth.returnTo", "/members?page=2#top");

    const { router } = await renderRoute("/", { locale: "en" });

    expect(router.state.location.pathname).toBe("/members");
    expect(router.state.location.href).toBe("/members?page=2#top");
    expect(globalThis.sessionStorage.getItem("auth.returnTo")).toBeNull();
  });

  it("保存した値が使えなければ `/` のまま表示し、値を消す", async () => {
    globalThis.sessionStorage.setItem("auth.returnTo", "//evil.example");

    const { router } = await renderRoute("/", { locale: "en" });

    expect(router.state.location.pathname).toBe("/");
    expect(globalThis.sessionStorage.getItem("auth.returnTo")).toBeNull();
  });

  it("先読みでは戻り先を読まず、消さない", async () => {
    const { router } = await renderRoute("/logged-out", { locale: "en" });
    globalThis.sessionStorage.setItem("auth.returnTo", "/orders");

    await router.preloadRoute({ to: "/" });

    expect(globalThis.sessionStorage.getItem("auth.returnTo")).toBe("/orders");
  });
});

/* @vitest-environment jsdom */

import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { expectStandaloneFrame } from "@/testing/expect-standalone-frame";
import { renderRoute } from "@/testing/render-route";

describe("ログアウト後の画面", () => {
  it.each([
    {
      locale: "ja" as const,
      heading: "ログアウトしました",
      link: "ログイン画面へ",
      title: "デモアプリケーション",
    },
    {
      locale: "en" as const,
      heading: "You have been logged out",
      link: "Go to the login page",
      title: "Demo application",
    },
  ])(
    "$locale：サイドバーなしのヘッダーとフッターと共に、ログアウトしたことと、ページ全体の遷移でログインへ移るリンクを出す",
    async ({ locale, heading, link, title }) => {
      await renderRoute("/logged-out", { locale });

      await expect(screen.findByRole("heading", { level: 1, name: heading })).resolves.toBeTruthy();
      expect(screen.getByRole("link", { name: link }).getAttribute("href")).toBe(
        "/oauth2/authorization/web",
      );
      expectStandaloneFrame(locale);
      await waitFor(() => {
        expect(document.title).toBe(title);
      });
    },
  );

  it("保存した戻り先を、利用者をまたいで残さないよう消す", async () => {
    globalThis.sessionStorage.setItem("auth.returnTo", "/orders/new");

    await renderRoute("/logged-out", { locale: "en" });

    expect(globalThis.sessionStorage.getItem("auth.returnTo")).toBeNull();
  });
});

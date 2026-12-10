/* @vitest-environment jsdom */

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { expectStandaloneFrame } from "@/testing/expect-standalone-frame";
import { renderRoute } from "@/testing/render-route";

describe("not found の表示", () => {
  it("どの route にも一致しない URL では、サイドバーなしのヘッダーとフッターと共に、枠の main の中に出す", async () => {
    await renderRoute("/no-such-page");

    const heading = await screen.findByRole("heading", { name: "ページが見つかりません" });
    expect(screen.getByRole("main")).toContainElement(heading);
    expectStandaloneFrame();
    expect(screen.queryByRole("button", { name: "メニューを開閉する" })).toBeNull();
  });

  it.each(["/members/foo"])(
    "ログインが要る route の配下の %s では、アプリシェルの main の中に出す",
    async (path) => {
      await renderRoute(path);

      const heading = await screen.findByRole("heading", { name: "ページが見つかりません" });
      expect(screen.getByRole("main")).toContainElement(heading);
      expect(screen.getByRole("button", { name: "メニューを開閉する" })).toBeTruthy();
    },
  );
});

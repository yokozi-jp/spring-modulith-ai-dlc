/* @vitest-environment jsdom */

import { ApiProblemError } from "@frontend/api/api-error";
import { createRootRoute, createRoute } from "@tanstack/react-router";
import type { AnyRoute } from "@tanstack/react-router";
import { screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { replaceTelemetryForTesting } from "@/lib/telemetry";
import { routeTree } from "@/routeTree.gen";
import { createGate } from "@/testing/gate";
import { renderRouter } from "@/testing/render-route";

type Sink = NonNullable<Parameters<typeof replaceTelemetryForTesting>[0]>;

const LoadedPage = (): ReactElement => <p>loaded</p>;

/** / の route に loader を持たせた木。/start は loader を持たず、/ へ移る前に開く画面にする。 */
const treeWithLoader = (loader: () => Promise<unknown>): AnyRoute => {
  const rootRoute = createRootRoute();
  return rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: "/", loader, component: LoadedPage }),
    createRoute({ getParentRoute: () => rootRoute, path: "/start" }),
  ]);
};

// router と React は、想定した loader のエラーを console へ出す。
const prepareLoaderFailure = (): void => {
  vi.spyOn(console, "warn").mockReturnValue();
  vi.spyOn(console, "error").mockReturnValue();
};

describe("router の既定値", () => {
  it("存在しない path では、言語に合わせた not found の表示と、ホームへ戻るリンクを出す", async () => {
    await renderRouter(routeTree, "/no-such-page", { locale: "en" });

    await expect(screen.findByRole("heading", { name: "Page not found" })).resolves.toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to home" }).getAttribute("href")).toBe("/");
  });

  it("loader が失敗したらエラーの詳細を出さず、再試行すると読み込んだ画面を出す", async () => {
    prepareLoaderFailure();
    const loader = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("internal detail"))
      .mockResolvedValue();
    const { user } = await renderRouter(treeWithLoader(loader), "/", { locale: "en" });

    await expect(
      screen.findByRole("heading", { name: "Something went wrong" }),
    ).resolves.toBeTruthy();
    expect(screen.getByText("The page could not be displayed. Try again.")).toBeTruthy();
    expect(screen.queryByText("internal detail")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    await expect(screen.findByText("loaded")).resolves.toBeTruthy();
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["about:blank の problem", { status: 403, title: "Forbidden", type: "about:blank" }],
    [
      "別のオリジンの更新の拒否",
      { status: 403, title: "Forbidden", type: "/problems/cross-origin-request-rejected" },
    ],
    ["problem のない応答", undefined],
  ])(
    "loader がテナントを選ぶ前でない 403 を返したら、%s でも再試行ではなくホームへのリンクを出す",
    async (_label, problem) => {
      prepareLoaderFailure();
      await renderRouter(
        treeWithLoader(() => Promise.reject(new ApiProblemError(403, problem))),
        "/",
        { locale: "en" },
      );

      await expect(screen.findByRole("heading", { name: "Access denied" })).resolves.toBeTruthy();
      expect(screen.getByText("You do not have permission to view this page.")).toBeTruthy();
      expect(screen.getByRole("link", { name: "Back to home" }).getAttribute("href")).toBe("/");
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    },
  );

  it("loader が 5xx を返したら、再試行を出す", async () => {
    prepareLoaderFailure();
    await renderRouter(
      treeWithLoader(() =>
        Promise.reject(
          new ApiProblemError(500, { status: 500, title: "Error", type: "about:blank" }),
        ),
      ),
      "/",
      { locale: "en" },
    );

    await expect(screen.findByRole("button", { name: "Try again" })).resolves.toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Access denied" })).toBeNull();
  });

  it("loader が投げたエラーをテレメトリへ送る", async () => {
    prepareLoaderFailure();
    const pushError = vi.fn<Sink["api"]["pushError"]>();
    replaceTelemetryForTesting({ api: { pushError } });
    const error = new Error("internal detail");
    await renderRouter(
      treeWithLoader(() => Promise.reject(error)),
      "/",
      { locale: "en" },
    );

    await expect.poll(() => pushError).toHaveBeenCalledWith(error);
  });

  it("loader の実行中は、言語に合わせた読み込み中の表示を出す", async () => {
    const loader = createGate();
    // renderRouter は最初の loader を終えてから描画するので、描画した後の遷移で loader を止める。
    const { router } = await renderRouter(
      treeWithLoader(() => loader.promise),
      "/start",
      {
        locale: "en",
        defaultPendingMs: 0,
      },
    );
    const navigation = router.navigate({ to: "/" });

    await expect(screen.findByRole("status")).resolves.toHaveProperty("textContent", "Loading…");

    loader.release();
    await navigation;
    await expect(screen.findByText("loaded")).resolves.toBeTruthy();
  });
});

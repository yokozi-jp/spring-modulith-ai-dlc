/* @vitest-environment jsdom */

import { readFileSync } from "node:fs";
import path from "node:path";

import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { loadCsf } from "storybook/internal/csf-tools";
import { describe, expect, it } from "vite-plus/test";

import { routeTree } from "@/routeTree.gen";
import { createTestQueryClient } from "@/testing/query-client";

// 画面の story を足したときに、この test を直さなくてよいよう、export を名前で列挙しない。
const { default: _meta, ...screens } = await import("./screens.stories");
const storiesFile = path.join(import.meta.dirname, "screens.stories.tsx");

const router = createRouter({
  history: createMemoryHistory(),
  routeTree,
  context: { queryClient: createTestQueryClient() },
});

/** path が開く画面の fullPath。どの画面も開かない path（root だけに一致、または前方だけが一致）は数えない。 */
const screenOpenedBy = (storyPath: string): string | undefined => {
  const { pathname } = new URL(storyPath, "http://localhost");
  const match = router.matchRoutes(pathname).at(-1);
  return match !== undefined && match.routeId !== "__root__" && match.pathname === pathname
    ? match.fullPath
    : undefined;
};

describe("画面の story", () => {
  it("サイドバーに、Storybook が story のファイルから読む日本語の名前を出す", () => {
    const csf = loadCsf(readFileSync(storiesFile, "utf8"), {
      fileName: storiesFile,
      makeTitle: (title) => title ?? "Screens",
    }).parse();
    const withoutJapaneseName = csf.indexInputs
      .filter(
        ({ name }) => !/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(name ?? ""),
      )
      .map(({ exportName }) => exportName);

    expect(csf.indexInputs).toHaveLength(Object.keys(screens).length);
    expect(
      withoutJapaneseName,
      'name が日本語でない story。story の object に { ...routeStory(path, handlers), name: "日本語の名前" } の形で直接書く',
    ).toStrictEqual([]);
  });

  it("routeTree の画面ごとに、その画面を開く story が screens.stories.tsx にある", () => {
    const covered = new Set(Object.values(screens).map(({ args }) => screenOpenedBy(args.path)));
    const uncovered = Object.keys(router.routesByPath).filter(
      (routePath) => !covered.has(routePath),
    );

    expect(
      uncovered,
      "story がない画面。frontend/apps/web/storybook/screens.stories.tsx に routeStory で足す",
    ).toStrictEqual([]);
  });

  it("どの画面も開かない path は、画面の story に数えない", () => {
    expect(
      ["/no-such-page", "/tenants/typo"].map((storyPath) => screenOpenedBy(storyPath)),
    ).toStrictEqual([undefined, undefined]);
    expect(screenOpenedBy("/members?page=2")).toBe("/members");
  });
});

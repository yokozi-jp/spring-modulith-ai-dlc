---
type: Convention
title: Storybook
description: 部品と、部品を組んだ画面を Storybook で見せる置き場所、書き方、検査を定め、部品や画面を追加するとき、story を書くときに読む。
tags: [convention, frontend, ui, storybook]
---

# Storybook

どんな部品があり、どの状態で、どう組むと画面になるかを、ブラウザで見て確かめるために Storybook を使う（[ADR-149](../adr/ADR-149-adopt-storybook-for-ui-parts-and-composed-screens.md)）。
部品の見た目の正は `packages/ui` の部品であり、story は見本である。

```bash
cd frontend/apps/web && vp run storybook         # http://localhost:6006
task fe-storybook-build                          # build が通ることを確かめる
```

## 置き場所

- **部品**：`packages/ui/src/<部品>.stories.tsx` に、部品と並べて置く。
  部品を足したら story も足す。
  足し忘れは `frontend/lint/workspace-layout.test.js` が、部品の名前を story が使っているかで検出する。
  `Input` と `Label` のように、別の部品の story（`field.stories.tsx`）の中で描画してよい。
- **アプリの共有 component**：`apps/web/src/components/<component>.stories.tsx` に、component と並べて置く。
- **画面**：`apps/web/storybook/screens.stories.tsx` に `routeStory(path, handlers)` で足す。
- **設定と補助**：`apps/web/storybook/` に置く。
  `main.ts` と `preview.tsx` が設定、`route-screen.tsx` と `route-story.ts` が画面の story の補助、`fixtures.ts` が API ごとの handler の組、`worker.ts` が MSW の Service Worker である。

story は coverage と `@frontend/ui` の export（`./*.stories` は `null`）から外れる。

## 画面の story

- 本番と同じ `routeTree` と `routerDefaults` で描画する。
  `QueryClient` は、失敗の状態を待たずに見せるためテストと同じ `createTestQueryClient` にする。
- backend は MSW の Service Worker（`storybook/public/mockServiceWorker.js`）が応える。
  既定のテナントの API は `worker.ts` が応え、story は `routeStory` の第 2 引数に、その画面が呼ぶ API の handler を足す。
  handler にない API は `onUnhandledRequest: "error"` で失敗にする。
- データは `src/testing/order-fixtures.ts` と `src/testing/tenancy.ts` を、テストと共有する。
  story 専用の固定の値を別に持たない。
  これらは MSW の server や Vitest に依存してはならない（Storybook はブラウザで動く）。
- `mockServiceWorker.js` は `msw` が生成する。
  `msw` の版を上げたら `pnpm exec msw init storybook/public --no-save` で更新する。
  Lint と整形の対象外である。

## 書き方

書き方は `eslint-plugin-storybook` の規則に任せる。
`**/*.stories.tsx` に全部 error で効かせる（`frontend/vite.config.ts` の `storybookRules`）。
規則を外す理由は、story が default export で `meta` を渡すことと、見本の文言を直接書くことの 2 つだけである。

- `meta` は `satisfies Meta<typeof 部品>` で書き、`component` を渡す。
  `title` は書かない（ファイルの場所から決まる）。
- story は PascalCase の名前で `export` する。

## 検査

- `task fe-check`：story の型と書き方。
- `task fe-knip`：story と設定の未参照。
- `task fe-storybook-build`：story の import と bundle。
  `task fe-verify` に含む。
  描画の失敗や、story が呼ぶ API の handler の不足は、build では見つからない。
  ブラウザで開いて確かめる。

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
task fe-storybook                                # http://localhost:6006
task fe-storybook-build                          # build が通ることを確かめる
```

## 置き場所

- **部品**：`packages/ui/src/<部品>.stories.tsx` に、部品と並べて置く。
  部品を足したら story も足す。
  足し忘れは `frontend/lint/workspace-layout.test.js` が、部品の名前を story が使っているかで検出する。
  `Input` と `Label` のように、別の部品の story（`field.stories.tsx`）の中で描画してよい。
- **アプリの共有 component**：`apps/web/src/components/<component>.stories.tsx` に、component と並べて置く。
- **画面**：`apps/web/storybook/screens.stories.tsx` に、route の画面ごとに足す（書き方は「画面の story」）。
- **設定と補助**：`apps/web/storybook/` に置く。
  `main.ts` と `preview.tsx` が設定、`route-screen.tsx` と `route-story.ts` が画面の story の補助、`fixtures.ts` が story ごとに足す handler の組、`worker.ts` が MSW の Service Worker である。

story は coverage と `@frontend/ui` の export（`./*.stories` は `null`）から外れる。

## 画面の story

story は `{ ...routeStory(path, handlers), name: "日本語の名前" }` で書く。
画面の状態（所属なし、読み込みの失敗など）は、同じ path に別の story を足して見せる。

- `name` はサイドバーに出る。
  Storybook は story のファイルを実行せずに読んで一覧を作るため、`name` は `routeStory` の中ではなく、story の object に直接書く。
- 本番と同じ `routeTree` と `routerDefaults` で描画する。
  `QueryClient` は、失敗の状態を待たずに見せるためテストと同じ `createTestQueryClient` にする。
- backend は MSW の Service Worker（`storybook/public/mockServiceWorker.js`）が応える。
  既定の API（選んだテナント、所属の一覧、ログインした利用者、サイドバーのメニューから移るメンバーの管理）は、`src/testing/default-handlers.ts` の組を `worker.ts` が渡して応える。
  Vitest の server（`src/testing/msw.ts`）も同じ組を使う。
  story は `routeStory` の第 2 引数に、既定にない API の handler だけを足す（既定で足りる画面は `[]` を渡す）。
  handler にない API は `onUnhandledRequest: "error"` で失敗にする。
- `RouteScreen` は、router を作るたびに `resetExpectedTenantForTesting` で文書が最初に見たテナントの ID（`@frontend/api/expected-tenant`）を消す。
  Storybook は story を切り替えても文書を読み直さないため、消さないと別のテナントを返す story で前の story のテナントの ID が要求に付く。
  ツールバーの言語を切り替えても router は作り直さないので、固定したテナントの ID は残る。
- データは `src/testing/tenancy.ts` の固定の値を、テストと共有する。
  story 専用の固定の値を別に持たない。
  これらは MSW の server や Vitest に依存してはならない（Storybook はブラウザで動く）。
- `mockServiceWorker.js` は `msw` が生成する。
  `msw` の版を上げたら `pnpm exec msw init storybook/public --no-save` で更新する。
  Lint と整形の対象外である。
- 画面の story は args が `path` だけで、callback も `play` もない。
  そのため `meta` の `parameters` で Controls と Actions を無効にし、操作の確かめは Vitest（`renderRoute`）に任せる。
  サイドバーのメニューで移る画面の API は既定で応えるが、それ以外の操作（役割の変更など）は handler のない API が失敗として見える。

## 言語

story の言語はブラウザの設定ではなく、ツールバーの「言語」で選ぶ（`preview.tsx` の `globalTypes.locale`）。
選べる言語は `src/i18n/resolve-locale.ts` の `supportedLocales` から作り、既定は `defaultLocale`（日本語）である。
`English` を選ぶと英語の文言を確かめられる。

## 書き方

書き方は `eslint-plugin-storybook` の規則に任せる。
`**/*.stories.tsx` に全部 error で効かせる（`frontend/vite.config.ts` の `storybookRules`）。
規則を外す理由は、story が default export で `meta` を渡すことと、見本の文言を直接書くことの 2 つだけである。

- `meta` は `satisfies Meta<typeof 部品>` で書き、`component` を渡す。
  `title` は書かない（ファイルの場所から決まる）。
- story は PascalCase の名前で `export` する。
- 部品の story は、`meta` の `component` から Controls を出す。
  `cva` の `variant` と `size` は、Storybook の docgen が選択肢を読み取れず「Set object」になる。
  `argTypes` に `control: "select"` を書き、選択肢は `Record<NonNullable<Props["variant"]>, true>` を `satisfies` した object のキーから作る。
  `variant` を足し忘れても、存在しない値を書いても、型エラーになる（`button.stories.tsx`）。
- 操作の手順を story で見せるときは `play` を書く。
  `userEvent` と `expect` の `await` 漏れは `typescript/no-floating-promises` が検査する（`task fe-check`）。

## 検査

- `task fe-check`：story の型と書き方。
- `task fe-coverage`：`apps/web/storybook/screens.test.ts` が、画面の story を 2 つ検査する。
  - route の画面ごとに、その画面を開く story がある。
    root だけに一致する path（存在しない URL）や、前方だけが一致する path（`/tenants/typo`）は、画面を開く story に数えない。
  - 画面の story の `name` が日本語である。
    Storybook の一覧と同じ解析（`storybook/internal/csf-tools` の `loadCsf`）で、story のファイルから読む。
- `task fe-knip`：story と設定の未参照。
- `task fe-storybook-build`：story の import と bundle。
  `task fe-verify` に含む。
  描画の失敗や、story が呼ぶ API の handler の不足は、build では見つからない。
  ブラウザで開いて確かめる。

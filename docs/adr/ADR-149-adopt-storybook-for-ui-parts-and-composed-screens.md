---
type: ADR
title: 'ADR-149: Storybook で部品と合成した画面を一覧する'
description: どんな部品があり、画面がどう組まれるかを見るために、Storybook を apps/web に置き、部品は packages/ui の story、画面は MSW で backend を差し替えた story で見せる決定。
tags: [adr, frontend, ui, storybook]
---

# ADR-149: Storybook で部品と合成した画面を一覧する

## Status

Proposed

## Date

2026-12-04

## Context

`packages/ui` の部品は 9 つあり、どんな部品があり、どの状態で、どう組むと画面になるかは、ソースを読まないと分からない。
部品を足すたびに、既存の部品を使えるかの判断が読み手の記憶に頼る。
画面を見るには backend、Keycloak、DB を含む stack を起動する必要があり、状態ごとの見た目（誤り、空、取消済み）を確かめにくい。

フロントエンドは Vite+（Vite 8 相当）と TypeScript 7 を使い、依存は公開から 7 日経った版だけを許す（`minimumReleaseAge`）。
画面のテストは生成した MSW の handler で backend を差し替えており、同じ handler が使える。

## Decision

Storybook 10（`@storybook/react-vite`）を `apps/web/storybook/` に置く。

- 部品の story は `packages/ui/src/<部品>.stories.tsx` に部品と並べる。
  `@frontend/ui` の export に story を出さない（`./*.stories` を `null` にする）。
- 合成した画面の story は `apps/web/storybook/screens.stories.tsx` に置く。
  本番と同じ route tree、`QueryClient`、i18n で描画し、backend は MSW の Service Worker（`storybook/public/mockServiceWorker.js`）が応える。
  story が使わない API は `onUnhandledRequest: "error"` で失敗にする。
- アプリの共有 component の story は、component と並べて `apps/web/src/components/` に置く。
- story のデータは `src/testing/` の MSW の server に依存しない fixture（`order-fixtures.ts`、`tenancy.ts`）と共有する。
  story の補助（`storybook/**`）は、テストと同じく MSW とテスト用 mock を import してよい。
- 書き方は `eslint-plugin-storybook` の廃止されていない規則を全部 error にして強制する。
  story は部品の見本なので、`react/jsx-no-literals` を外し、default export（`meta`）を許す。
- `packages/ui` の部品を story が使っていないと、`workspace-layout.test.js` が落ちる。
  部品を足したら story も足す。
- story は coverage の対象から外す。
- addon は入れない。

## Consequences

### Positive

- 部品の一覧と状態を、stack を起動せずブラウザで見られる。
- 画面の story が、本番と同じ route と生成 handler で組まれるので、API の型が変わると story の型検査が落ちる。

### Negative

- 開発依存が増える（`storybook`、`@storybook/react-vite`、`eslint-plugin-storybook` とその推移的依存、約 57 パッケージ）。
  Dependabot と脆弱性対応の対象が増える。
- story と fixture（`storybook/fixtures.ts`）を、画面と API の変更に合わせて保つ必要がある。
- 生成物の `mockServiceWorker.js` をリポジトリに置く。
  `msw` の版を上げたら `pnpm exec msw init storybook/public --no-save` で更新する。
- Storybook 10 の `vite-plus` の peer は `^0.1.15 || ^0.2.0` で、`vite-plus` 1.6.0 とは合わない。
  警告のみで、build と描画は確かめた。

### Neutral

- Storybook の build（`task fe-storybook-build`）は `task fe-verify` に含め、CI で走らせる。
  build が見つけるのは import と bundle の壊れだけで、描画の失敗や handler の不足は見つからない。
- a11y addon や interaction test は入れていない。
  必要になったときに別の判断にする。

## Alternatives Considered

### 選択肢1: `/ui-catalog` ルートを apps/web に置く

- **Description**：開発時だけの route に、部品の見本を並べる。
- **Pros**：依存が増えない。
- **Cons**：状態の切り替え、引数の操作、画面ごとの API の差し替えを自作することになり、story の形式の標準も持てない。

### 選択肢2: Storybook を入れない

- **Description**：ソースと画面の起動で確かめる。
- **Pros**：保守する物が増えない。
- **Cons**：部品の一覧が見えず、重複した部品を作る誘因が残る。

## References

- [ADR-025: shadcn/ui の Base UI 版と Tailwind CSS を採用する](ADR-025-adopt-shadcn-base-ui-and-tailwind.md)
- [Storybook](../frontend/storybook.md)
- [フロントエンドの UI とスタイル](../frontend/ui-and-style.md)

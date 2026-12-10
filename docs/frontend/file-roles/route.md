---
type: Convention
title: ファイルの役割：route
description: frontend/apps/web/src/routes に置く TanStack Router の route file と pathless layout の定義、置き場所と命名、loader と beforeLoad の必須の記述、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。画面の URL を足すとき、loader、beforeLoad、validateSearch、layout を書くとき、route の近くにテストを置くときに読む。
tags: [convention, frontend, file-role]
---

# ファイルの役割：route

route file は、URL と画面を接続する TanStack Router の file-based route であり、`src/routes/` に置いて `Route` を一つ export する。
業務機能の画面は `features` から import して `component` に渡し、初期描画の data は loader から `preloadQuery` で cache に入れる。
ログインとテナントの確認は、pathless layout の `beforeLoad` に置く。
route の責務と形の正文は[フロントエンドのルーティングと状態管理](../routing-and-state.md)にある。

## 定義

URL ごとに、path、path parameter、search parameter、loader、error の境界、画面の component を結び付ける場所が要る。
**route file** は、`createFileRoute`（ルートだけは `createRootRouteWithContext`）で一つの URL か一つの layout を定義するファイルである。
TanStack Router plugin が、route file から `src/routeTree.gen.ts` を生成する。

route file は、業務機能の画面を実装する場所ではない。
業務機能の画面の表示と利用者の操作は [feature の画面](feature-page.md)に置き、route file はその component を `component` に渡す。
複数の feature を一つの画面で使うときは、route で合成する（[業務機能の境界](../architecture.md#業務機能の境界)）。

**pathless layout** は、`_` で始まる directory と、その `route.tsx` である。
URL の path を増やさずに、配下の route に `beforeLoad` と layout の component を共有させる。
今は、ログインとアプリシェルの `_authenticated` と、選んだテナントを確かめる `_authenticated/_tenant` がある（[認証が要る画面とアプリシェル](../routing-and-state.md#認証が要る画面とアプリシェル)）。

## 置き場所と命名

- `frontend/apps/web/src/routes/` に directory 形式で置き、形は[routeの形](../routing-and-state.md#routeの形)に従う。
- 一覧は `index.tsx`、新規は `new.tsx`、詳細は `$<parameter>/index.tsx` にする（`items/index.tsx`、`items/new.tsx`、`items/$itemId/index.tsx`）。
  一覧だけの画面は、`members.tsx` のように 1 つのファイルにしてよい。
- `route.tsx` は、子が共有する `beforeLoad`、`loader`、`validateSearch`、layout があるときだけ作る。
- ログインが要る画面は `_authenticated/` の下に置く。
  テナントを選んだ後だけ出す業務の画面は、さらに `_tenant/` の下に置く。
- path と parameter の名前は[フロントエンドのURL設計](../url-design.md)に従う。
- route の近くに置くテストは、route の候補から外すため、ファイル名を `-` で始める（`routes/-logged-out.test.tsx`、`routes/_authenticated/_tenant/-index.test.tsx`）。

## 必須の記述

- `export const Route = createFileRoute("<route id>")({ ... })` を一つだけ書く。
- 初期描画の data は、loader で生成の `get<Operation>SuspenseQueryOptions()` を `preloadQuery`（`src/api/preload-query.ts`）に渡して cache に入れる。
  画面は同じ引数で生成の `use<Operation>Suspense()` を呼んで読む（[状態表示の分担](../routing-and-state.md#状態表示の分担)）。
- 一つの画面が複数の query を使うときは、loader で `Promise.all` に並べて同時に取得する。
- loader と `beforeLoad` は、`__root.tsx` の `createRootRouteWithContext<{ queryClient: QueryClient }>()` が渡す `context.queryClient` を使う。
- search parameter は `validateSearch` で検証し、loader が使う値だけを `loaderDeps` で取り出す。
- 存在しない resource は、loader で `ApiProblemError` の 404 を捕まえて `notFound()` を投げる。
  表示は router の `defaultNotFoundComponent` が受け持つ。
- route に入る前の判定（テナントを選んでいないときの移動）は、`beforeLoad` で `redirect()` を投げる。
- `redirect()` と `notFound()` は TanStack Router が throw で受け取るため、`typescript/only-throw-error` を行単位で抑制し、理由を書く。
- layout の component は `<Outlet />` を描画する。
- `_authenticated/` の下の画面の route は、ホームを除いて、`staticData` の `breadcrumb` に画面の名前の message key を書く（[画面の名前とパンくず](../routing-and-state.md#画面の名前とパンくず)）。
- Loading と Error の表示は route file に書かず、`src/router-defaults.ts` の既定の component に任せる。

## 依存してよいもの、してはいけないもの

- **依存してよいもの**：`@tanstack/react-router`、`@frontend/api/endpoints/<tag>/<tag>` の生成 query options と、route file の component が読む生成 Hook（`useFindCurrentTenantSuspense`）、`@frontend/api/zod/<tag>/<tag>.zod` の生成 schema、`@frontend/api/api-error` の `ApiProblemError` と `isTenantNotSelected`、`@/api/preload-query`、`@/components/` の共有の component、`@/features/<feature>/` の画面と [feature の module](feature-module.md)（search parameter の検証と、一覧の取得の引数）、`@/lib/`（`withDefaultsOnInvalid`）。
- **依存してはいけないもの**：TanStack Query の取得と mutation の Hook（`useQuery`、`useSuspenseQuery`、`useMutation` など）、`@frontend/api/api-fetch`、Base UI（`@base-ui/**`）、テスト用の部品（`msw`、`@/testing/**`、`@testing-library/**`）、テレメトリの SDK（`@grafana/*`）、global の `fetch` と `XMLHttpRequest`。

## 最小の例と典型的な例

最小の例は、所属の管理の画面を接続する `routes/_authenticated/_tenant/members.tsx` である。
`validateSearch` が生成の schema で search parameter の `page` を検証し（通らない値は既定値へ戻す）、loader が `loaderDeps` の `page` のページを cache に入れる。
`TenantMembersPage` は、同じ引数の `useListTenantMembersSuspense(listTenantMembersParams(page))` で読む。
`page` の扱いは[テーブル画面のページング](../table-screens.md#page-の-search-parameter)に従う。

```tsx
import { getListTenantMembersSuspenseQueryOptions } from "@frontend/api/endpoints/tenancy/tenancy";
import { listTenantMembersQueryPageDefault } from "@frontend/api/zod/tenancy/tenancy.zod";
import { createFileRoute, stripSearchParams } from "@tanstack/react-router";

import { preloadQuery } from "@/api/preload-query";
import { listTenantMembersParams, listTenantMembersSearch } from "@/features/tenancy/member-list";
import { TenantMembersPage } from "@/features/tenancy/pages/tenant-members-page";
import { withDefaultsOnInvalid } from "@/lib/search-params";

export const Route = createFileRoute("/_authenticated/_tenant/members")({
  staticData: { breadcrumb: "tenancy.manageMembers" },
  validateSearch: withDefaultsOnInvalid(listTenantMembersSearch),
  // 最初のページは /members だけで表し、/members?page=1 という別の URL を作らない（docs/frontend/url-design.md）。
  search: { middlewares: [stripSearchParams({ page: listTenantMembersQueryPageDefault })] },
  loaderDeps: ({ search: { page } }) => ({ page }),
  loader: ({ context, deps: { page } }) =>
    preloadQuery(
      context.queryClient,
      getListTenantMembersSuspenseQueryOptions(listTenantMembersParams(page)),
    ),
  component: TenantMembersPage,
});
```

詳細の画面は、loader で `ApiProblemError` の 404 と 400 を捕まえて `notFound()` を投げる。
400 は path の UUID の形の誤りで、利用者には存在しない resource と同じに見せる。
次は架空の品目の詳細（`routes/_authenticated/_tenant/items/$itemId/index.tsx`）の loader である。

```tsx
export const Route = createFileRoute("/_authenticated/_tenant/items/$itemId/")({
  loader: async ({ context, params }) => {
    try {
      await preloadQuery(context.queryClient, getFindItemByIdSuspenseQueryOptions(params.itemId));
    } catch (error) {
      if (error instanceof ApiProblemError && (error.status === 404 || error.status === 400)) {
        // oxlint-disable-next-line typescript/only-throw-error -- TanStack Router は notFound() の戻り値を投げる形で not found を扱う。
        throw notFound();
      }
      throw error;
    }
  },
  component: ItemDetailPage,
});
```

典型的な例は、pathless layout で選んだテナントを確かめる `routes/_authenticated/_tenant/route.tsx` の `Route` である（抜粋）。
component を持たず、選んだテナントの確認と、確認できなかったときのテナントを選ぶ画面への移動だけを `beforeLoad` に置く。
テナントの名前は、`routes/_authenticated/route.tsx` がアプリシェルのサイドバーへ渡す。

```tsx
export const Route = createFileRoute("/_authenticated/_tenant")({
  beforeLoad: async ({ context }) => {
    try {
      await preloadQuery(context.queryClient, getFindCurrentTenantSuspenseQueryOptions());
    } catch (error) {
      if (isTenantNotSelected(error)) {
        // oxlint-disable-next-line typescript/only-throw-error -- TanStack Router は redirect を throw で受け取る。
        throw redirect({ to: "/tenants" });
      }
      throw error;
    }
  },
});
```

## 対応するテスト

業務機能の route は、[feature の画面](feature-page.md#対応するテスト)のテストが `renderRoute`（`src/testing/render-route.tsx`）で route ごと描画して確かめる。
`renderRoute` は、`main.tsx` と同じ provider と `routerDefaults` で router を作り、最初の loader を終えてから描画する。
`beforeLoad` の移動は `features/tenancy/pages/tenants-page.test.tsx` が確かめている。
app shell の中の not found は `components/route-not-found.test.tsx` が確かめている。

業務機能に属さない route は、route の近くに `-` で始まるテストを置く。
書き方は実在する `routes/-logged-out.test.tsx` を読む。

## アンチパターン

- 業務機能の画面の表示と操作を route file に書く。
- component の mount の後に取得を始める。
  loader の取得と直列になり、waterfall ができる。
- loader の query options と画面の生成 Hook に異なる引数を渡す。
  query key が一致せず、同じ data を二度取得する。
- loader から `ensureQueryData` を直接呼ぶ。
- 存在しない resource の 404 を捕まえず、再試行できるエラーとして表示する。
- 一つの route file に component を二つ以上書く。
- `routeTree.gen.ts` を手で編集する。
  再生成と検査は[生成物](../testing.md#生成物)に従う。
- route の近くのテストを、`-` で始めない名前で置く。
  TanStack Router plugin が、そのファイルを route の候補として扱う。

## 作成時のチェックリスト

- [ ] `src/routes/` に directory 形式で置き、ファイル名を kebab-case にする。［Oxlint で検査：unicorn/filename-case］
- [ ] 一覧、新規、詳細を `index.tsx`、`new.tsx`、`$<parameter>/index.tsx` にし、`route.tsx` は子が共有する `beforeLoad`、`loader`、`validateSearch`、layout があるときだけ作る。［自分で点検］
- [ ] ログインが要る画面は `_authenticated/` の下に、テナントを選んだ後の業務の画面は `_tenant/` の下に置く。［自分で点検］
- [ ] 業務機能の画面は feature の画面を `component` に渡し、route file に表示と操作を書かない。［自分で点検］
- [ ] component を一つのファイルに一つだけ書く。［Oxlint で検査：react/no-multi-comp］
- [ ] 初期描画の data は、loader で生成の `get<Operation>SuspenseQueryOptions()` を `preloadQuery` に渡し、画面が呼ぶ生成の `use<Operation>Suspense()` と同じ引数にする。［自分で点検］
- [ ] loader から `ensureQueryData` を呼ばない。［Oxlint で検査：typescript/no-deprecated］
- [ ] 複数の query は `Promise.all` で並べて取得する。［自分で点検］
- [ ] 存在しない resource は、loader で `notFound()` を投げる。［自分で点検］
- [ ] `redirect()` と `notFound()` を投げる行の抑制に、同じ行の `--` の後に、TanStack Router が throw で受け取る理由を書く。［理由の有無は Oxlint で検査：disable-reason/require-disable-reason。内容は自分で点検］
- [ ] layout の component は `<Outlet />` を描画する。［自分で点検］
- [ ] `_authenticated/` の下の画面の route は、ホームを除いて、`staticData` の `breadcrumb` に画面の名前の message key を書く。［key の誤りは型検査で、書き忘れは Vitest で検査：src/routes/_authenticated/-layout.test.tsx］
- [ ] 文言を JSX に直接書かず、catalog の key を `t` で引く。［JSX の子は Oxlint で検査：react/jsx-no-literals。属性の文言は自分で点検］
- [ ] TanStack Query の取得と mutation の Hook、`apiFetch`、Base UI、テスト用の部品、テレメトリの SDK を import しない。［Oxlint で検査：no-restricted-imports］
- [ ] `fetch` と `XMLHttpRequest` を直接使わない。［Oxlint で検査：no-restricted-globals、no-restricted-properties］
- [ ] 業務機能の route は、画面のテストが `renderRoute` で確かめる。業務機能に属さない route は、`-` で始まるテストを route の近くに置く。［自分で点検］

---
type: Convention
title: テーブル画面のページング
description: ページ番号で切り替えるテーブル画面の、@frontend/ui の DataTable の使い方、page の search parameter と loader の依存、ページを切り替えたときの前の行と読み込み中と失敗の表示を定める規約。一覧 API をテーブルで見せる画面を作るとき、ページ番号で切り替える一覧の取得を書くときに読む。
tags: [convention, frontend, table, pagination]
---

# テーブル画面のページング

テーブル画面は `@frontend/ui/data-table` の `DataTable` で描画し、`page`、`limit`、応答の `totalItems` を渡す。
`page` は route の search parameter にして `loaderDeps` に入れ、画面は loader と同じ引数の `use<Operation>Suspense()` で読む。
この文書は、ページ番号と総件数を見せる一覧に適用する。
`page` と `cursor` の使い分けは[クエリパラメータ](../web-api/query-parameters.md)に従い、理由は [ADR-155](../adr/ADR-155-use-page-and-limit-for-table-screen-lists.md) に示す。

## DataTable

`DataTable`（`frontend/packages/ui/src/data-table.tsx`）は、サーバーが切り出した 1 ページの行と、最初、前、次、最後のページへ移るボタンと、画面が `labels.pageStatus` で渡す文言（「2 / 5 ページ」など）でページの位置を出す。
TanStack Table を `manualPagination: true` にし、`rowPaginationFeature` を登録し、`totalItems` を `rowCount` に渡している。
`pageIndex = page - 1` と `page = pageIndex + 1` の変換は `DataTable` の中だけにあり、画面は API と同じ 1 から数える `page` だけを扱う。

画面は次を渡す。

- **`columns`**：列の `id`、見出しの `header`、行から cell の中身を返す `renderCell`。
- **`data`**：応答の `items`。
- **`getRowId`**：行の一意な ID（`userId` など）。
- **`page`、`limit`、`totalItems`**：search parameter の `page`、画面の 1 ページの件数、応答の `totalItems`。
- **`onPageChange`**：移る先の `page` を受け、search parameter へ書く関数（`routeApi.useNavigate()` の `navigate({ search: { page } })`）。
- **`labels`**：ページ送りの領域の名前、4 つのボタンの名前、位置の文言を作る関数。
  `@/lib/pagination-labels` の `paginationLabels(t)` を渡し、catalog の `pagination.*` を画面ごとに並べない。

`renderCell` は component として描画されず、描画のたびに関数として呼ばれる。
画面の component の中で、操作の callback や `isPending` を閉じ込めた `renderCell` を書いてよい。
cell の中の入力は、列を作り直しても作り直されず、focus と値を保つ（`data-table.test.tsx` が確かめる）。

最後のページより後ろの `page`（最後の行を外した後など）では、行を出さず、最初、前、最後のページへのボタンを押せる。
前と最後のボタンは、最後のページ（0 件なら 1 ページ目）へ移る。
押せないボタンは `disabled` ではなく `aria-disabled` にし、押した後に押せなくなったボタンも focus を保つ。
位置の文言は `role="status"` で、移った後のページを読み上げる。
`limit` は search parameter にしない。
既定の件数で足りる画面は、生成の `<operationId>QueryLimitDefault`（`listTenantMembersQueryLimitDefault`）を渡し、件数を手で書かない。
`limit` か検索条件を search parameter にするときは、変えたときに `page` を 1 に戻す。

## page の search parameter

route は、[feature の module](file-roles/feature-module.md) の `listTenantMembersSearch`（生成の `page` に int32 の上限を足した schema）を、`withDefaultsOnInvalid` で包んで `validateSearch` に渡す。
既定値の `page` は、`stripSearchParams` で URL から外す（[フロントエンドのURL設計](url-design.md#search-parameter)）。
loader と画面が同じ query key を作るよう、`page` と `limit` を組む関数を [feature の module](file-roles/feature-module.md) に置く。

```tsx
export const Route = createFileRoute("/_authenticated/_tenant/members")({
  staticData: { breadcrumb: "tenancy.manageMembers" },
  validateSearch: withDefaultsOnInvalid(listTenantMembersSearch),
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

画面は `routeApi.useLoaderDeps()` で `page` を読み、`use<Operation>Suspense(listTenantMembersParams(page))` で一覧を読む。
1 未満、数でない、整数でない、int32 の上限（2147483647）を超える `page` は、1 ページ目として読み、URL から `page` を外す（[不正な値](url-design.md#不正な値)）。
int32 の上限は、生成の schema にないので、feature の module の `listTenantMembersSearch` が足す。
Orval が契約の `format: int32` から上限を作らず、契約に `maximum` を足すと oasdiff が破壊的変更と判定するためである。

## ページを切り替えたときの表示

ページの切り替えも、ほかの画面への遷移と同じく loader で読み、[状態表示の分担](routing-and-state.md#状態表示の分担)に従う。
TanStack Query の `placeholderData: keepPreviousData` と suspense なしの `use<Operation>` は使わない。

- **初めて開くページ**：router は、そのページの loader が終わるまで今の画面と前のページの行を描画し続ける。
  router の `pendingMs`（既定は 1 秒）を過ぎても終わらなければ、画面の全体が `RoutePending` に替わり、届くと新しいページを出す。
  `tenant-members-page-paging.test.tsx` が、読み終えるまで前の行が見えることを確かめる。
- **一度開いたページ**：cache の行をすぐに出し、古ければ行を出したまま裏で取り直す。
  更新の後に無効化したページは、`preloadQuery` が `staleTime` を 0 にするので、loader が取り直しを待つ。
  その間は初めて開くページと同じく今の画面の行が残り、`pendingMs` を過ぎると `RoutePending` に替わる。
  suspense の Hook は `staleTime` を 1 秒より短くしないので、loader が入れた直後の cache は mount で取り直さない。
- **失敗**：初めて開くページの取得の失敗は、loader が投げて `RouteError` に届き、再試行を出す。

前の行が残るのは、初めて開くページでは `pendingMs` の間だけである。
`keepPreviousData` で残し続けない理由は [ADR-155](../adr/ADR-155-use-page-and-limit-for-table-screen-lists.md) に示す。

## 関連資料

- [ADR-155: テーブル画面の一覧は page と limit でページングし、無限スクロールの一覧は cursor を使う](../adr/ADR-155-use-page-and-limit-for-table-screen-lists.md)
- [クエリパラメータ](../web-api/query-parameters.md)
- [フロントエンドのURL設計](url-design.md)
- [TanStack Table: Pagination](https://tanstack.com/table/latest/docs/guide/pagination)
- [TanStack Router: Search Params](https://tanstack.com/router/latest/docs/framework/react/guide/search-params)

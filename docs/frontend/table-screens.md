---
type: Convention
title: テーブル画面のページング
description: TanStack Table でページングするテーブル画面の、page と pageIndex の対応、総件数の渡し方、ページを切り替えたときの前の行の残し方を定める規約。一覧 API を TanStack Table と shadcn のデータテーブルで見せる画面を作るとき、ページ番号で切り替える一覧の取得を書くときに読む。
tags: [convention, frontend, table, pagination]
---

# テーブル画面のページング

テーブル画面は、TanStack Table を `manualPagination: true` にし、サーバーが返す `totalItems` を `rowCount` に渡す。
`pageIndex` は API の `page` から 1 を引いた値にする。
この文書は、ページ番号と総件数を見せる一覧に適用する。
`page` と `cursor` の使い分けは[クエリパラメータ](../web-api/query-parameters.md)に従い、理由は [ADR-155](../adr/ADR-155-use-page-and-limit-for-table-screen-lists.md) に示す。

## TanStack Table の設定

- `pagination.pageIndex` は `page - 1` にする。
- `pagination.pageSize` は `limit` にする。
- `rowCount` は応答の `totalItems` にする。
- `data` は応答の `items` にし、取得前は空の配列にする。

- `manualPagination: true` にし、行のページ分けをサーバーに任せる。
- `rowPaginationFeature` を `features` に登録する。
  登録しないと、総ページ数と最初、最後のページへの移動が使えない。
- `state.pagination` を渡す表は、`onPaginationChange` で `page` へ書き戻す。
  書き戻さないと、ページの切り替えが画面に反映されない。
- `pageIndex = page - 1` と `page = pageIndex + 1` の変換は、画面の一か所だけに置く。
- 検索条件か `limit` を変えたときは、`page` を 1 に戻す。

## 前のページの行を残す

ページを切り替えるあいだ、新しいページが届くまで前のページの行を残す方法として、TanStack Query の `placeholderData: keepPreviousData` を使う。
この option は `use<Operation>Suspense()` が受け付けないので、生成の `use<Operation>`（suspense なし）に `query: { placeholderData: keepPreviousData }` を渡す。

この読み方は、画面の主な内容を `use<Operation>Suspense()` で読むと定める[状態表示の分担](routing-and-state.md#状態表示の分担)と食い違う。
次の点は、最初のテーブル画面を作るときに確かめて決め、決めた内容をこの文書と状態表示の分担に書く。

- 取得の失敗が `RouteError` に届かず、ページを切り替えた後の失敗で表が空になる。
- loader が preload した最初のページを、suspense なしの Hook が mount 時に取り直す。
- `page` を search parameter にして loader の依存（`loaderDeps`）に入れれば、`use<Operation>Suspense()` のまま前の行を残せる可能性がある。

## 関連資料

- [ADR-155: テーブル画面の一覧は page と limit でページングし、無限スクロールの一覧は cursor を使う](../adr/ADR-155-use-page-and-limit-for-table-screen-lists.md)
- [クエリパラメータ](../web-api/query-parameters.md)
- [フロントエンドのURL設計](url-design.md)
- [TanStack Table: Pagination](https://tanstack.com/table/latest/docs/guide/pagination)
- [TanStack Query: Paginated Queries](https://tanstack.com/query/latest/docs/framework/react/guides/paginated-queries)

---
type: ADR
title: 'ADR-155: テーブル画面の一覧は page と limit でページングし、無限スクロールの一覧は cursor を使う'
description: ADR-013 の既定の cursor 方式を、ページ番号と総件数を見せるテーブル画面の一覧では page と limit と totalItems に改め、無限スクロールの一覧は cursor のまま使う決定。
tags: [adr, backend, frontend, api, pagination]
---

# ADR-155: テーブル画面の一覧は page と limit でページングし、無限スクロールの一覧は cursor を使う

## Status

Proposed

## Date

2026-12-10

## Context

[ADR-013](ADR-013-standardize-http-api-contracts.md) は、一覧のページングの既定を不透明な `cursor` と `limit` にし、総件数を返さない。
ページ番号への直接移動が確認された画面だけは、OpenAPI に理由と上限を記録して offset 方式を使える。

一覧は TanStack Table と shadcn のデータテーブルで見せる。
どちらも offset を前提にしている。

- TanStack Table のページングの状態は `pageIndex` と `pageSize` で、総ページ数は `rowCount` から計算する。
- shadcn のデータテーブルの例は「Page 1 of 10」と最初、最後へのボタンを持ち、Pagination の部品はページ番号を並べる。

cursor のままでは、前のページへ戻るための cursor の履歴、総件数がないこと、ページ番号へ飛べないことを、テーブル画面ごとに作り込むことになる。
テーブル画面の一覧が例外ではなく標準になるので、画面ごとに理由を OpenAPI へ記録する運用は、毎回同じ理由を書くだけになる。

現在のコードに、ページングする API と画面はない。
`cursor` と `nextCursor` は docs にだけある。
改める実装はない。

## Decision

一覧の使い方で、ページングの方式を二つに分ける。

- **テーブル画面の一覧**：ページ番号と総件数を見せる一覧は `page` と `limit` を受け、`items` と `totalItems` を返す。
- **無限スクロールの一覧**：ページ番号と総件数を見せない一覧は、ADR-013 のとおり `cursor` と `limit` を受け、`items` と省略可能な `nextCursor` を返す。

`page` と `limit` の規則は次のとおりにする。

- `page` は 1 から数える。
- `page` が 1 未満、`limit` が 1 未満または 100 超の要求は、400 の `/problems/validation-error` で拒否する。
- 最後のページより後ろの `page` は、200 で空の `items` と `totalItems` を返す。
- 並び順には一意な tie-breaker を含める。
  offset 方式でも、行の順序を一つに決めるためである。
- offset の `(page - 1) * limit` は `long` で計算する。
  `int` で掛けると、大きな `page` であふれる。
- `totalItems` は、検索条件に合う全件の数とする。

一つの一覧に二つの方式を同時には持たせない。
テーブル画面の一覧が使う API は `page` 方式だけにし、無限スクロールの一覧が使う API は `cursor` 方式だけにする。

ADR-013 の「成功応答とページング」の、次の記述を改める。

- 既定方式は不透明なカーソルであること。
- 総件数は既定で返さないこと。
- ページ番号への直接移動が確認された画面だけが、理由と上限を OpenAPI に記録して offset 方式を使えること。

ADR-013 の `limit` の既定値と上限、並び順の tie-breaker、カーソルを並び順と検索条件へ結び付けること、クライアントがカーソルの内容を解釈しないことは、そのまま残す。
Link ヘッダー（RFC 8288）で次のページの位置を返すかは、この ADR では決めず、[#964](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/964) で扱う。

ページングの共通の型（`page` と `limit` を持つ値、`items` と `totalItems` を持つ応答）は、まだ作らない。
利用者になる最初の一覧 API が実在してから、その API の Controller、検索条件、応答の実際の形に合わせて `shared` へ足すかを決める。

## Consequences

### Positive

- ページ番号への移動、最初と最後のボタン、「Page 1 of 10」の表示が、TanStack Table の `manualPagination` と `rowCount` だけで作れる。
- 前のページへ戻るための cursor の履歴を、画面ごとに持たなくてよい。
- ページングの方式が、画面の形（テーブルか無限スクロールか）から決まる。

### Negative

- offset は、ページを読む間に行が増減すると、前後のページで行の重複と欠落が起きる。
  並び順に一意な tie-breaker を含めても、この重複と欠落は防げない。
- offset が深いほど、PostgreSQL が読み捨てる行が増える。
  `limit` の上限が 100 でも、最後のページ近くの要求は遅くなる。
- `totalItems` のために、一覧の SQL のほかに件数の SQL が要る。
  二つの SQL は同じトランザクションで流しても、READ COMMITTED では別の時点を読むことがあり、`totalItems` と `items` が一時的に食い違う。

### Neutral

- 共通の型を作らないので、最初のページングする一覧 API が、`page`、`limit`、`totalItems` の形を決める。
  二つ目の一覧 API が現れたときに、重複を `shared` へ寄せるかを決める。
  ADR-013 が OpenAPI の components から参照すると定めるページ応答も、最初の一覧 API で決める。
- 無限スクロールの一覧は、今のところ予定がない。
  必要になったとき、ADR-013 の `cursor` の規則を使う。
- Link ヘッダーの扱いは #964 の決定に従う。

## Alternatives Considered

### 選択肢1: ADR-013 のまま、テーブル画面ごとに例外として offset を使う

- **Description**：画面ごとに、ページ番号への移動が要る理由と上限を OpenAPI に記録する。
- **Pros**：ADR を改めずに済む。
- **Cons**：テーブル画面が標準になるので、例外が標準になり、同じ理由を毎回書く。
  総件数を返す規則も例外のたびに決める。

### 選択肢2: すべての一覧を cursor のままにし、テーブル画面で補う

- **Description**：前のページの cursor の履歴をフロントエンドが持ち、総件数は別の API で取る。
- **Pros**：更新中の大きな一覧で、offset 由来の重複と欠落が起きない。
- **Cons**：ページ番号へ飛べない。
  TanStack Table と shadcn のデータテーブルが前提にする `pageIndex` と `rowCount` に、画面ごとに作り込んで合わせる。

### 選択肢3: すべての一覧を page と limit にする

- **Description**：無限スクロールの一覧も `page` で読む。
- **Pros**：方式が一つになる。
- **Cons**：無限スクロールはページ番号と総件数を使わないので、offset の利点がない。
  読んでいる間の更新で重複と欠落が起きる欠点だけを、cursor で避けられる一覧にも持ち込む。

### 選択肢4: ページングの共通の型を今作る

- **Description**：`shared` に `page` と `limit` を持つ値と、`items` と `totalItems` を持つ応答の型を先に足す。
- **Pros**：最初の一覧 API から使え、`limit` の既定値と上限を一か所に書ける。
- **Cons**：利用者がいないので、Controller が `@RequestParam` で項目ごとに受ける形（[クエリパラメータ](../web-api/query-parameters.md)）、検索条件の record に検査を持たせない規則（[クラスの役割：検索条件](../backend/class-roles/search-criteria.md)）、OpenAPI に出る応答のスキーマ名に合うかを確かめられない。
  合わない型は、最初の一覧 API で作り直す。

## References

- [ADR-013: HTTP API 契約を標準化する](ADR-013-standardize-http-api-contracts.md)
- [ADR-058](ADR-058-use-path-absolute-relative-uri-for-problem-types.md)
- [TanStack Table: Pagination](https://tanstack.com/table/latest/docs/guide/pagination)
- [shadcn/ui: Data Table](https://ui.shadcn.com/docs/components/radix/data-table)
- [Zalando RESTful API Guidelines: Pagination](https://github.com/zalando/restful-api-guidelines/blob/main/chapters/pagination.adoc)
- [#960](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/960)
- [#964](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/964)

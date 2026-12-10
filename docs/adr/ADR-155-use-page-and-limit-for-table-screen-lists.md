---
type: ADR
title: 'ADR-155: テーブル画面の一覧は page と limit でページングし、無限スクロールの一覧は cursor を使う'
description: ADR-013 の既定の cursor 方式を、ページ番号と総件数を見せるテーブル画面の一覧では page と limit と totalItems に改め、無限スクロールの一覧は cursor のまま使う決定。ページングの共通の部品（shared.paging と @frontend/ui の DataTable）、集約の子のページの読み方、前の行の残し方、契約の版も決める。
tags: [adr, backend, frontend, api, pagination]
---

# ADR-155: テーブル画面の一覧は page と limit でページングし、無限スクロールの一覧は cursor を使う

## Status

Accepted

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

この ADR を起こした時点では、ページングする API と画面はなかった。
`cursor` と `nextCursor` は docs にだけあり、改める実装もなかった。

Proposed の間に、実在する唯一の一覧であるメンバー一覧（`listTenantMembers`、[#969](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/969)）を最初の利用者にして、Decision を書き直した。
最初に書いた Decision は、ページングの共通の型を最初の一覧 API が実在してから決めるとしていた。
この Issue では、二つ目からの一覧 API とテーブル画面が同じ部品をそのまま使えることも求められた。
書き直したのは、共通の部品、集約の子のページの読み方、ページを切り替えたときの前の行の残し方、契約の版の四点である。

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

### 共通の部品

ページングの共通の部品を、最初の一覧 API と一緒に作る。
二つ目からの一覧 API とテーブル画面は、部品を変えずに使う。

- **backend**：`shared.paging` に `Paging` と `Page` を置く。
  `Paging` は `page` と `limit` を持ち、`long` の `offset()` と、`@RequestParam` の `defaultValue` に書く既定値と上限の定数を持つ。
  Controller は `page` と `limit` を `@RequestParam` で受け、範囲を Bean Validation で検査する。
  `Paging` は値を検査しない（[クラスの役割：検索条件](../backend/class-roles/search-criteria.md)の、検索条件に検査を持たせない規則と同じ）。
  `Page` は `items` と `totalItems` を持ち、読み込んだ全件から切り出す `slice` と、行を写す `map` を持つ。
- **frontend**：`@frontend/ui` に `DataTable` を置く。
  TanStack Table を `manualPagination: true` にし、`rowPaginationFeature` を登録し、`totalItems` を `rowCount` に渡す。
  `pageIndex = page - 1` の変換、最初、前、次、最後のページへのボタン、「2 / 5 ページ」の表示を持つ。
  cell は列の `renderCell` を関数として呼び、TanStack Table の `flexRender` で描かない。
  `flexRender` は cell の関数を component として描くので、描画のたびに作り直した関数では cell の中身が作り直され、入力の focus が外れる（Vitest で確かめた）。

API と画面ごとに持つものは次のとおりにする。

- **応答の record**：`items` と `totalItems` を API ごとの Response に持たせ（`TenantMembersDetailsResponse`）、総称型の共通の Response を作らない。
  OpenAPI のスキーマの名前と説明を API ごとに出すためである。
- **モジュールルートの型**：参照のインタフェースの引数は `int page` と `int limit`、参照の結果は `List` の行と `long totalItems` にする。
  モジュールルートの型は標準型だけを持つ規則（`moduleApiDoesNotExposeInternalTypes`）を変えず、QueryService が `Paging` と `Page` に直す。
- **画面**：1 ページの件数、列、`DataTable` に渡す catalog の文言（`pagination.*`）。

### 集約の子のページ

メンバー一覧は、Tenant 集約の子（所属）の一覧である。
QueryService は SQL を書かず、Repository は集約ルートだけを返す（[クラスの役割：QueryService](../backend/class-roles/query-service.md)）。
このため、QueryService は Tenant 集約を 1 回読み、所属を `Page.slice` で切り出す。
`lockNo`、`items`、`totalItems` が同じ 1 回の読み取りから決まるので、一覧の SQL と件数の SQL が READ COMMITTED で別の時点を読む食い違いが起きない。
`lockNo` は応答に残す。
集約ルートの一覧のページを読む Repository のメソッドは、最初にそのような一覧を作るときに決める。

### ページを切り替えたときの表示

テーブル画面は `page` を search parameter にして `loaderDeps` に入れ、`use<Operation>Suspense()` のまま読む。
TanStack Query の `placeholderData: keepPreviousData` は使わない。

メンバー一覧の画面で、次の動きを Vitest と、検証スタックの Chromium（応答を 2.5 秒遅らせた実行）で確かめた。

- 初めて開くページは、loader が終わるまで前のページの行が残り、router の `pendingMs`（既定は 1 秒）を過ぎると画面の全体が `RoutePending` に替わる。
- 一度開いたページは、cache の行をすぐに出す。
- 取得の失敗は `RouteError` に届き、再試行を出す。

`keepPreviousData` は suspense なしの Hook にしか渡せず、使うとページを切り替えた後の失敗が `RouteError` に届かない。
[状態表示の分担](../frontend/routing-and-state.md#状態表示の分担)の例外を、テーブル画面ごとに作ることになる。
前の行が 1 秒までしか残らないことは受け入れ、それより遅い読み込みは、ほかの画面への遷移と同じ `RoutePending` で伝える。

### 契約の版

`listTenantMembers` は `limit` の既定値 20 で、全件を返していた応答が 20 件で切れる。
任意のパラメータと応答の項目の追加は後方互換だが、`limit` を送らないクライアントの結果が変わり、[APIの互換性と廃止](../web-api/versioning.md)の「利用者に影響する振る舞いを変更する」に当たる。
このため、`info.version` を 2.1.0 から 3.0.0（MAJOR）に上げる。

oasdiff（`task api-breaking`）は破壊的変更を報告しない。
changelog は info の 4 件（`page` と `limit` の任意のパラメータ、400 の応答、応答の必須の項目 `totalItems` の追加）だけである。
oasdiff が落ちないので、`api-breaking-approved` ラベルは要らない。
意図した破壊的変更として、[APIを変更する](../web-api/runbook-api-change.md)の手順 9 のとおり、Pull Request の題に `!` を付け、本文に理由、影響、移行方法を書く。
パスの版（`/api/v1`）は上げない。
クライアントは同じ変更で直す共同配備の SPA だけで、移行期間が要らないためである（[ADR-013](ADR-013-standardize-http-api-contracts.md)）。

## Consequences

### Positive

- ページ番号への移動、最初と最後のボタン、「Page 1 of 10」の表示が、TanStack Table の `manualPagination` と `rowCount` だけで作れる。
- 前のページへ戻るための cursor の履歴を、画面ごとに持たなくてよい。
- ページングの方式が、画面の形（テーブルか無限スクロールか）から決まる。
- 二つ目からの一覧 API とテーブル画面は、`Paging`、`Page`、`DataTable` を変えずに使い、`limit` の既定値と上限と `pageIndex` の変換を書き直さない。

### Negative

- offset は、ページを読む間に行が増減すると、前後のページで行の重複と欠落が起きる。
  並び順に一意な tie-breaker を含めても、この重複と欠落は防げない。
- offset が深いほど、PostgreSQL が読み捨てる行が増える。
  `limit` の上限が 100 でも、最後のページ近くの要求は遅くなる。
- `totalItems` のために、一覧の SQL のほかに件数の SQL が要る。
  二つの SQL は同じトランザクションで流しても、READ COMMITTED では別の時点を読むことがあり、`totalItems` と `items` が一時的に食い違う。
  集約の子のページは、この食い違いがない代わりに、要求のたびに集約の子をすべて読む。
  所属が多いテナントでは遅くなる。
- ページを切り替える読み込みが `pendingMs` を過ぎると、前の行が消えて画面の全体が `RoutePending` に替わる。
- 共同配備の間に SPA と backend の版がずれると、古い SPA は最初の 20 件だけをページの操作なしで出す。

### Neutral

- ADR-013 は、ページ応答を OpenAPI の components の共通の schema から参照するとしていた。
  この ADR は、共通のページ応答の schema を作らず、API ごとの応答の schema に `items` と `totalItems` を持たせる。
- 集約ルートの一覧のページを読む Repository のメソッドの形は、最初の利用者で決める。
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

### 選択肢4: ページングの共通の型を作らず、二つ目の一覧 API まで待つ

- **Description**：最初の一覧 API は自分のモジュールに `page`、`limit`、`totalItems` を持ち、二つ目の一覧 API が現れたときに `shared` へ寄せる。
- **Pros**：利用者が二つになってから、共通にする範囲を決められる。
- **Cons**：二つ目の一覧 API とテーブル画面が、`limit` の既定値と上限、offset の `long` の計算、`pageIndex` の変換、ページ送りのボタンを書き直す。
  最初の一覧 API で、Controller が `@RequestParam` で項目ごとに受ける形と、OpenAPI の応答のスキーマ名に合う範囲（定数と値の型までで、応答の型は含めない）を確かめられたので、待つ理由がなくなった。

### 選択肢5: ページ応答の総称型を共通にする

- **Description**：`shared` に `items` と `totalItems` を持つ総称型の応答（`PageResponse<T>`）を置き、各 API がそれを返す。
- **Pros**：応答の record を API ごとに書かずに済む。
- **Cons**：springdoc が使う swagger-core は、総称型の応答の schema に `PageResponseTenantMemberResponse` のように型引数をつないだ名前を付ける（`ModelConverters` で確かめた）。
  schema の説明も、総称型の record の Javadoc の一つになり、API ごとに書けない。
  `lockNo` のように一覧ごとに足す項目を持てず、結局 API ごとの record が要る。

### 選択肢6: 集約の子のページを、QueryService の SQL か子の Repository で読む

- **Description**：所属のページを `OFFSET` と `LIMIT` の SQL で読み、件数を別の SQL で数える。
- **Pros**：要求のたびに子をすべて読まない。
- **Cons**：QueryService は SQL を書かず、Repository は集約ルートだけを返す規則を破る。
  一覧と件数とロック番号が別の SQL になり、READ COMMITTED では食い違う。

### 選択肢7: keepPreviousData で前の行を残す

- **Description**：テーブル画面だけ suspense なしの `use<Operation>` に `placeholderData: keepPreviousData` を渡し、新しいページが届くまで前の行を残し続ける。
- **Pros**：遅い読み込みでも、前の行と画面の見出しが残る。
- **Cons**：ページを切り替えた後の失敗が `RouteError` に届かず、Loading と Error を画面ごとに作る。
  loader の preload と、画面の mount の取り直しの扱いも画面ごとに決める。

## References

- [ADR-013: HTTP API 契約を標準化する](ADR-013-standardize-http-api-contracts.md)
- [ADR-058](ADR-058-use-path-absolute-relative-uri-for-problem-types.md)
- [TanStack Table: Pagination](https://tanstack.com/table/latest/docs/guide/pagination)
- [shadcn/ui: Data Table](https://ui.shadcn.com/docs/components/radix/data-table)
- [Zalando RESTful API Guidelines: Pagination](https://github.com/zalando/restful-api-guidelines/blob/main/chapters/pagination.adoc)
- [#960](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/960)
- [#964](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/964)
- [#969](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/969)
- [TanStack Router: Data Loading](https://tanstack.com/router/latest/docs/framework/react/guide/data-loading)

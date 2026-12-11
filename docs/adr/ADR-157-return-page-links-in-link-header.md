---
type: ADR
title: 'ADR-157: ページングする一覧は、ほかのページの位置を相対参照の Link ヘッダーで返す'
description: page と limit の一覧は first、prev、next、last を、cursor の一覧は next を、RFC 8288 の Link ヘッダーに相対参照で載せる。本文の totalItems と nextCursor は残す。
tags: [adr, web-api, paging, http]
---

# ADR-157: ページングする一覧は、ほかのページの位置を相対参照の Link ヘッダーで返す

## Status

Proposed

## Date

2026-12-10

## Context

[ADR-155](ADR-155-use-page-and-limit-for-table-screen-lists.md)は、本文の`totalItems`と`nextCursor`でページの位置を示す。
SPA 以外のクライアント（CLI、汎用の HTTP クライアント、外部の連携）は、URL の組み立て方を知らなければページをめくれない。
一覧の API を増やしてから付け直すと、全部の一覧を直すことになる。

RFC 8288 の`Link`ヘッダーで関係する URL を返せば、クライアントは`rel`をたどるだけでめくれる。
このリポジトリは`server.request.header.forwarded.strategy: framework`で`X-Forwarded-*`を解釈するが、`X-Forwarded-Prefix`は無視する（[ADR-122](ADR-122-raise-spring-boot-4-2-after-spring-modulith-2-2.md)）。

## Decision

ページングする一覧の応答に、`Link`ヘッダーで次の関係を返す。

- **page と limit の一覧**：該当する`first`、`prev`、`next`、`last`だけを付ける。
  `page`が1で1ページに収まる一覧と空の一覧には付けない。
  最後のページより後ろの`page`では、`prev`が最後のページを指す。
- **cursor の一覧**：`nextCursor`があるときだけ`next`を付ける。

URL は要求のpathとqueryを元に`page`（または`cursor`）と`limit`だけを置き換え、`q`と`sort`を保つ。
相対参照にする。
RFC 8288 は要求の URL を基準に解決するので、プロキシの配下でも公開側の URL で解決される。
本文の`totalItems`と`nextCursor`は残す。
SPA は本文を使い、`Link`を読まない。

page と limit の一覧は`PageLinks`で作る。
cursor の一覧は、最初の一覧を作るときに同じ形の関数を足す。

## Consequences

### Positive

- SPA 以外のクライアントが、URL を組み立てずにページをめくれる。
- 相対参照なので、ホスト名、スキーム、プロキシの構成に依存しない。
- 廃止の通知（`Deprecation`、`Sunset`、`Link`）の`rel`と、同じ`Link`ヘッダーに並べられる。

### Negative

- 一覧の Controller ごとに、`Link`ヘッダーを付ける処理と OpenAPI の記述が要る。
- クライアントは相対参照を、要求の URL を基準に解決する必要がある。

### Neutral

- cursor の一覧の関数は、最初の cursor の一覧まで作らない。

## Alternatives Considered

### 選択肢1: 本文だけで示す

- **Description**：現状のまま、`totalItems`と`nextCursor`だけを返す。
- **Pros**：変更がない。
- **Cons**：SPA 以外のクライアントが URL の組み立て方を知る必要があり、一覧を増やしてから付け直すと全部に手が入る。

### 選択肢2: 絶対 URL の Link ヘッダー

- **Description**：要求から絶対 URL を組み立てて返す。
- **Pros**：クライアントが解決しなくてよい。
- **Cons**：公開側の host と prefix を正しく復元する前提が要り、`X-Forwarded-Prefix`は無視するので、プロキシの構成で壊れうる。

### 選択肢3: 本文に links を持たせる

- **Description**：`_links`のような項目を本文に足す。
- **Pros**：本文だけで完結する。
- **Cons**：本文の形を増やし、`Link`ヘッダーを読む汎用クライアントの慣習から外れる。

## References

- [RFC 8288: Web Linking](https://www.rfc-editor.org/rfc/rfc8288)
- [ADR-155](ADR-155-use-page-and-limit-for-table-screen-lists.md)
- [ADR-013](ADR-013-standardize-http-api-contracts.md)
- [レスポンスボディの形式](../web-api/response-body.md#ページを指すlinkヘッダー)
- [#964](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/964)

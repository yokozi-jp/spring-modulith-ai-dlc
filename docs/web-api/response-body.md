---
type: Convention
title: レスポンスボディの形式
description: APIが返すJSONの形、一覧の包み方、値がない項目の表し方、日時と暦日、区分値の返し方、区分値の一覧の置き場所を定める規約。APIの応答スキーマを設計するとき、画面のプルダウンなどに使う区分値の扱いを決めるときに読む。
tags: [convention, web-api, json, future-arch-guidelines]
---

# レスポンスボディの形式

JSONの応答は、フロントエンドが加工せずに使える形に整えて返し、一覧は配列をオブジェクトで包む。
値がない項目は`null`を返さず、項目そのものを省く。
区分値はenumの名前だけを返し、区分値の一覧と表示名はフロントエンドが持つ。

## 応答の形

縦横の変換、粒度の調整、並び順のように画面のために必要な加工は、バックエンドで行ってから返す。
バックエンドで加工するほうが品質を保証しやすいためである。
ただし、特定の画面の要件に合わせてリソースの表現を崩しすぎない。
DBのテーブル構造をそのまま応答にしない。

## 一覧の包み方

一覧は配列をトップレベルにせず、`items`属性に配列を持つオブジェクトで返す。
件数やページングの情報を後から追加できるようにするためである。
ページングの項目は、一覧の使い方で二つに分かれる。

- **テーブル画面の一覧**：`items`と、検索条件に合う全件の数`totalItems`を返す。
- **無限スクロールの一覧**：`items`と、省略可能な`nextCursor`を返す。

使い分けの決定は[ADR-155](../adr/ADR-155-use-page-and-limit-for-table-screen-lists.md)、単一リソースを共通のenvelopeで包まないことは[ADR-013](../adr/ADR-013-standardize-http-api-contracts.md)に従う。

テーブル画面の一覧（`page=1&limit=2`）の例を示す。

```json
{
  "items": [
    { "id": "0b6c8f6e-2f4a-4c1e-9d3b-7a1e5c2d4f60", "name": "Item 1" },
    { "id": "5f0c2a8e-7d1b-4c3a-9e6f-1a2b3c4d5e6f", "name": "Item 2" }
  ],
  "totalItems": 42
}
```

最後のページより後ろの`page`の応答の例を示す（規則は[クエリパラメータ](query-parameters.md#共通の語彙)）。

```json
{ "items": [], "totalItems": 42 }
```

無限スクロールの一覧の例を示す。

```json
{
  "items": [
    { "id": "0b6c8f6e-2f4a-4c1e-9d3b-7a1e5c2d4f60", "name": "Item 1" },
    { "id": "5f0c2a8e-7d1b-4c3a-9e6f-1a2b3c4d5e6f", "name": "Item 2" }
  ],
  "nextCursor": "b3BhcXVl"
}
```

## ページを指すLinkヘッダー

ページングする一覧の応答は、本文の`totalItems`と`nextCursor`に加えて、ほかのページの位置を`Link`ヘッダーで返す（RFC 8288）。
SPAは本文を使い、`Link`ヘッダーを読まない。
SPA以外のクライアントが、URLを組み立てずに`rel`をたどってページをめくれるようにするためである。

- **page と limit の一覧**：該当する`first`、`prev`、`next`、`last`だけを付ける。
  最初のページは`first`と`prev`を、最後のページは`next`と`last`を持たない。
  最後のページより後ろの`page`は、`prev`が最後のページを指し、`next`を持たない。
  `page`が1で、1ページに収まる一覧と空の一覧は、`Link`ヘッダーを付けない。
- **cursor の一覧**：`nextCursor`があるときだけ`rel="next"`を付ける。

URLは、要求のpathとqueryを元に`page`または`cursor`だけを置き換え、`q`、`sort`、`limit`を保つ。
相対参照にする。
RFC 8288は要求のURLを基準に解決するので、プロキシの配下でも公開側のURLで解決され、`X-Forwarded-Prefix`を無視する構成でも壊れない。
決定は[ADR-157](../adr/ADR-157-return-page-links-in-link-header.md)に従う。

```text
Link: </api/v1/current-tenant/members?page=1&limit=20>; rel="first", </api/v1/current-tenant/members?page=2&limit=20>; rel="prev", </api/v1/current-tenant/members?page=4&limit=20>; rel="next", </api/v1/current-tenant/members?page=5&limit=20>; rel="last"
```

実装は`PageLinks`（page と limit の一覧）で、Controllerが`ResponseEntity`の`Link`ヘッダーに付け、OpenAPIの200の応答に`Link`ヘッダーを書く。
cursor の一覧は、最初の一覧のAPIを作るときに同じ形の関数を足す。
[ADR-013](../adr/ADR-013-standardize-http-api-contracts.md)の廃止の通知（`Deprecation`、`Sunset`、`Link`）の`rel`（`deprecation`、`sunset`など）は、同じ`Link`ヘッダーにカンマで並べてよい。

## 値がない項目

値が存在しない項目は、`null`を返さず項目そのものを省く。

```json
{ "id": "00001", "name": "Bob" }
```

バックエンドは[application.yaml](../../backend/src/main/resources/application.yaml)の`spring.jackson.default-property-inclusion: non_null`でこの形を出力する。
OpenAPIでは、省略されうる項目を`nullable`ではなく任意項目（`required`に含めない）として定義する。
PATCHで項目を削除するための`null`は[HTTPメソッドの使い分け](http-methods.md)に従う。

## 日時

日時はUNIXタイムスタンプではなく文字列で返す。
絶対時刻の形式と精度は[日時とタイムゾーンの規約](../datetime/timezone-conventions.md)に従う。
精度はマイクロ秒とする。
小数部は`Instant.toString()`と同じく、値に応じて0桁、3桁、6桁のいずれかで出力する。
受け手は小数部の桁数に依存せずに解析する。

暦日は絶対時刻ではなく、`full-date`（`2023-09-30`）の文字列で返す。
UTCの0時の瞬間で返さない。
形式、項目名の規則、検査は[日時とタイムゾーンの規約](../datetime/timezone-conventions.md#暦日のapiとsql)に従う。

## 区分値

区分値は、DBに格納しているenumの名前だけを返し、表示名を返さない（[ADR-065](../adr/ADR-065-store-category-values-as-enum-names.md)）。

```json
{ "userId": "0b6f2c1e-4d3a-4e5f-8a7b-9c0d1e2f3a4b", "role": "ADMIN" }
```

区分値の一覧と表示名はフロントエンドが持ち、区分値を取得するAPIを作らない。
表示名は[フロントエンドの国際化](../frontend/i18n.md)のmessage catalogに置く。
区分値を追加するときは、バックエンドとフロントエンドを同じ変更で更新する。

次の場合は、この方針を見直す。

- **公開API**：区分値に加えて、表示名を返す。
- **モバイルアプリ**：アプリの審査を待たずに区分値を増減できるよう、区分値を取得するAPIを用意する。

## エラー

エラー応答の形式は[ADR-013](../adr/ADR-013-standardize-http-api-contracts.md)に従う。
ステータスコードの選択は[HTTPステータスコードの選択](status-codes.md)に従う。

## 出典

- フューチャー株式会社「Web API設計ガイドライン」（[アーキテクチャ設計ガイドライン](https://future-architect.github.io/arch-guidelines/documents/forWebAPI/web_api_guidelines.html)、commit `e309a6d`）、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)
- このリポジトリの規約に合わせて抜粋、再構成、改変している。取り込みの方針は [ADR-040](../adr/ADR-040-import-future-architecture-guidelines.md) に従う。

---
type: Convention
title: フロントエンドのURL設計
description: 画面のURLパス、path parameter、search parameterの構成と命名、不正なsearch parameterの扱い、URLに含めない値を定める規約。routeを追加するとき、画面間で値を受け渡す方法を決めるとき、search parameterの検査を書くときに読む。
tags: [convention, frontend, routing, url, future-arch-guidelines]
---

# フロントエンドのURL設計

画面のURLは操作対象のリソースを複数形の名詞で表し、識別子をpath parameter、条件をsearch parameterで渡す。
pathの語はkebab-case、parameter名はlowerCamelCaseにし、末尾にスラッシュを付けない。
バックエンドへ振り分けるpathを画面に使わず、session IDやtokenをURLに含めない。

## パスの構成

画面のpathは、その画面が操作するリソースを中心に構成する。
以下の `{userId}` はpath parameterを表す記法である。

- リソースは複数形の名詞で表す（`/members`）。
- 個々のリソースは識別子で表す（`/members/{userId}`）。
- 親子関係は階層で表す（`/tenants/{tenantId}/members/{userId}`）。
- 新規作成、編集、承認などの操作は、リソースのpathの後ろに操作名を一つ付けて表す（`/members/new`、`/members/{userId}/edit`、`/members/{userId}/approve`）。

`search`、`get`、`delete` のような動詞と、`detail` のように情報を足さない語をpathに入れない。
リソース名は、意味が通じる範囲で略さない。
一つの画面に到達するURLは一つにし、同じ内容を別のpathやsearch parameterで表す代替URLを作らない。

TanStack Routerのfile-based routingでは、path parameterを `$userId` のように書く。
末尾のスラッシュは、TanStack Routerの `trailingSlash` を既定の `never` のまま使って付けない。

## 予約されたパス

配信点がバックエンドへ振り分けるpathは、[ビルドと配信](build-and-delivery.md#配信点の条件)に定める。
画面のpathにはこれらを使わない。
ログインはSPAのrouteではなく、バックエンドの認証開始URLから始める。
ログアウト後の画面は、ログインを要求しない `/logged-out` とする。
ログインに失敗した後の画面は、ログインを要求しない `/login-failed` とする（[APIの認証、セッション、権限](../web-api/authentication-and-session.md#ログインの失敗)）。
同じ文書でAPIが成功した後に401を受けたときの画面は、ログインを要求しない `/session-expired` とする（[状態表示の分担](routing-and-state.md#状態表示の分担)）。
これらのpathはリソースではなく状態を表す画面であり、リソースを中心にpathを構成する規則の例外とする。

## 命名

- pathの語はkebab-caseにする（`/tenant-members`）。
- path parameterとsearch parameterの名前はlowerCamelCaseにする（`userId`、`tenantId`）。
- search parameterは `?key=value` の形にし、値だけの `?value` を使わない。

## search parameter

検索条件、filter、sorting、pageのように、共有や再訪に使う条件はsearch parameterに置く。
検索フォームやfilterの値は、検索や適用の操作のたびにsearch parameterへ反映する。
状態の置き場所の全体は[フロントエンドのルーティングと状態管理](routing-and-state.md)に従う。

search parameterはrouteの `validateSearch` で型と既定値を検証する。
既定値を持つsearch parameterは、routeの `search.middlewares` に `stripSearchParams` を置き、既定値と同じ値をURLから外す。
外さないと、同じ画面が `/members` と `/members?page=1` の二つのURLで表され、routerが開いたURLを書き換えてloaderをもう一度呼ぶ。
componentから `URLSearchParams` で直接読み書きせず、直列化はTanStack Routerの既定に従う。

### 不正な値

URLは手で書き換えられ、ブックマークや共有で古い値も残る。
再試行しても直らないエラー画面を出さず、検査に通らない値は既定値へ戻して画面を表示する（`?page=abc` は1ページ目）。
TanStack Routerも、不正なsearch parameterにはfallbackを用意するよう勧めている（[Search Params](https://tanstack.com/router/latest/docs/framework/react/guide/search-params)）。

テーブル画面の一覧の `page` は、`apps/web/src/lib/page-search.ts` の `pageSearch` に生成のschemaの `page` を渡して作る。
`pageSearch` は、検査に通らない `page` を1ページ目にし、Orvalが作らないint32の上限を足す。
schemaはroute fileに書かず、feature の module に置く。

ほかのsearch parameterは、既定値を持つkeyのschemaに、`.default(既定値)`、`.catch(既定値)` をこの順に付ける。
`.catch` だけではlinkの `search` が必須になる。
`.catch` は、lintの `promise/prefer-await-to-then` に当たるので、行に理由つきの `oxlint-disable-next-line` を書く。
`.catch` を含む連鎖が複数行になると、`unicorn/prefer-top-level-await` も当たるので、`.catch` の前で変数に分ける。
戻すと別のデータを見せてしまうkey（絞り込みなど）は、`.default` だけにして、エラー画面を出す。
値の範囲は、生成のschemaの `minimum` と `maximum` に従う。

## URLに含めない値

- session ID、ID token、access tokenを含めない。認証はsession cookieで行う（[ADR-007](../adr/ADR-007-session-based-auth-with-oidc-pkce.md)）。
- tracking code、`location=nearby` や `time=last-week` のように利用者や時点で意味が変わる値、timestampのように変化し続ける値を含めない。URLの寿命が短くなり、同じ画面に複数のURLが生まれるためである。
- URLで見せてはならないデータを含めない。このデータは[ブラウザに保持するデータとキャッシュ](browser-storage-and-cache.md)に従ってmemoryに置く。

## 公開ページ

認証なしで第三者が閲覧する公開ページを作る場合は、意味を持たない文字列をpathに入れず、浅く直感的な階層にする。

## 出典

- フューチャー株式会社「Webフロントエンド設計ガイドライン」（[アーキテクチャ設計ガイドライン](https://future-architect.github.io/arch-guidelines/documents/forWebFrontend/web_frontend_guidelines.html)、commit `e309a6d`）、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)
- このリポジトリの規約に合わせて抜粋、再構成、改変している。取り込みの方針は [ADR-040](../adr/ADR-040-import-future-architecture-guidelines.md) に従う。

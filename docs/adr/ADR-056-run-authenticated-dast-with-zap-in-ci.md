---
type: ADR
title: 'ADR-056: CI で OWASP ZAP による認証付きの DAST を実行する'
description: vp preview の同一オリジンに対し、OWASP ZAP の Automation Framework で認証付きの passive scan を PR ごとに、active scan を週 1 回と手動実行で行い、検出は Code Scanning に送ってスキャンの成立だけをゲートにする決定。
tags: [adr, security, ci, dast, zap]
---

# ADR-056: CI で OWASP ZAP による認証付きの DAST を実行する

## Status

Proposed

## Date

2026-10-04

## Context

いまのセキュリティ検査は静的解析と依存の検査だけで、Semgrep、Trivy、zizmor が担っている。
動いているアプリに HTTP を送って検査する DAST はない。
このため、ヘッダー、Cookie 属性、エラー応答の設定の退行と、注入系の脆弱性は、実行時の挙動としては確かめていない。

業務 API はまだ一つもなく、コミット済みの OpenAPI 契約は `paths: {}` である。
未認証で到達できるのは health、OAuth2 のログイン、`/error`、API 文書だけで、それ以外は認証が要る。
このため、未認証のスキャンではほとんどの応答が 401 か Keycloak への 302 になり、検査できる範囲が狭い。

CSRF は Spring Security の `csrf.spa()` で、`__Host-XSRF-TOKEN` Cookie（ADR-066）の値を `X-XSRF-TOKEN` Header で送り返させる。
GET、HEAD、TRACE、OPTIONS 以外はすべてトークンが要り、除外パスはない。
ZAP の anti-CSRF 処理はフォームのトークンしか扱わず、この Header を付けられない。

backend は SPA を配信しない。
[ADR-014](ADR-014-use-same-origin-spa-security-boundary.md) は、SPA と backend を一つの HTTPS origin で公開し、SPA の CSP は入口が付けると決めている。
本番の配信点はまだないので、同一オリジンを再現できるのは Vite の proxy だけである。
`vp build` のあとの `vp preview` は dev server の proxy を引き継ぎ、本番用の CSP を返す。

アプリの利用者の対応づけ（#374）で、ログインが DB へ利用者を書くようになった。
DAST の環境は空の DB のままだったため、ログインが失敗し、前提確認が 401 で止まった。
そこで、この ADR の Decision と Consequences を、DAST の環境でもマイグレーションを実行する形に書き直した。

セッションの Cookie を `__Host-APP_SESSION`（`Secure`）にしたため（[ADR-119](ADR-119-harden-session-cookie-with-host-prefix.md)）、自動検出のセッション管理ではログインも利用者の要求も Cookie を失った。
そこで、セッション管理の Decision を、Firefox の pref と script で Cookie を付ける形に書き直した。

その後、業務 API が増え、`openapi/openapi.yaml` は `/api/v1/*` の 12 のパスを持つようになった。
しかし、従来型の spider だけの探索は `/api/v1/*` に一度も届かなかった。
週 1 回の active scan（run 46433041021、2026-11-30）のレポートに出た URL は、`/`、`/logged-out`、`/robots.txt`、`/sitemap.xml`、`/api`、`/api/missing`、`/oauth2/*`、`/login/oauth2/code/web` だけで、active scan は 1 分 37 秒で終わった。
SPA は業務 API を JavaScript から呼ぶので、HTML のリンクをたどる spider はその URL を見つけられない。
そこで、コミット済みの OpenAPI 契約を取り込む形に Decision を書き直した。

取り込んだ operation は、パスとクエリの変数に変数名を入れ、有効な `Idempotency-Key` を付けずに送られた。
ローカルの active scan では、backend が記録した例外の 739 件のうち 554 件が入力の検証の 400 で、業務の規則の違反（422）まで届いたのは 24 件だけだった（[#854](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/854)）。
そこで、実在の ID と要求ごとの `Idempotency-Key` を script で付ける形に Decision を書き直した。

ZAP チームは 2026-07-06 に、モダンな Web アプリの探索には AJAX spider ではなく Client Spider（`spiderClient` job）を使うよう勧めた。
同じ記事は、従来の spider も見つかる endpoint が違うので併用するよう勧めている。
Client Spider は、OWASP PTK（ブラウザ拡張の SAST、IAST、DAST の規則）を動かせる探索でもある。
そこで、`docker/zap/passive.yaml` の spider の後に `spiderClient`（`user: test-admin`）を足し、`task scan-dast` を 3 回流して測った（[#938](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/938)）。
`zaproxy/zap-stable:2.17.0` に同梱の Client add-on は alpha 版（0.30.0）である。

- 所要時間は、既定の待ち時間で 22 秒と 24 秒、待ち時間を延ばして（`pageLoadTime: 5`、`actionWaitTime: 2`、`shutdownTime: 30`）50 秒だった。
  CI の passive ジョブの timeout は 30 分である。
- Sites Tree のノードは、3 回とも `spiderClient` の前後で同じだった（37、39、42）。
- `spiderClient` が実際に開いたのは `/` だけだった。
  Client Map の 19 ノードのうち 14 は未訪問で、SPA の route `/members` も未訪問だった。
  待ち時間を延ばしても変わらず、たどらない原因は調べていない。
- 2 回目と 3 回目は、`/logout` を context の `excludePaths` から外して流した。
  `/logout` への要求は出ず、`spiderClient` の後も `GET /api/v1/current-tenant` は 200 で、ログイン状態は保たれた。
  ログイン状態を保った要因が、ブラウザの Cookie か `app-session.js` かは分けていない。

SPA が業務 API を呼ぶ経路は、コミット済みの契約から Orval が生成した client だけである（[ADR-024](ADR-024-adopt-orval-for-frontend-api-client.md)）。
`packages/api` の外で `fetch` と `XMLHttpRequest` を使うことは、lint が禁じている（[ADR-092](ADR-092-split-frontend-into-vite-plus-workspace.md)）。
そのため、`openapi` job が送る operation が、SPA の呼ぶ業務 API のすべてである。
画面の path は、最後の segment に `.` を含まなければ、配信点がどれも同じ `index.html` で答える（[ADR-148](ADR-148-deliver-frontend-with-s3-and-cloudfront.md)）。
そのため、Client Spider が route を開いても、サーバーの応答は変わらない。

開発者は dev 環境（5173、8080、18080）を動かしたまま検査したい。
CI の既存ジョブ（`hadolint.yml` の backend イメージの検査）は、`docker/compose-test.yml` と `.env.test` で依存と backend を起動しており、この手順は流用できる。

## Decision

OWASP ZAP を DAST に採用する。
イメージは `zaproxy/zap-stable` を tag と digest の両方で固定し、`docker run --network host` で起動する。
設定は ZAP Automation Framework の plan YAML で書き、`docker/zap/` に置く。

passive scan と active scan の plan を分ける。
どちらの plan も、context、認証、ログイン状態の判定、セッション、ユーザーの設定を同じ内容にそろえる。

スキャン対象は `vp preview` で起動した同一オリジンの `http://localhost:4173` とする。
preview は proxy で backend の `http://localhost:18081` へ転送する。
backend は `.env.test` を使い、`SERVER_PORT=18081` だけを環境変数で上書きする。
依存は `docker/compose-test.yml` の `backend-smoke` profile で起動し、Keycloak（`127.0.0.1:8081`）はスキャン範囲から外す。
redirect_uri が `http://localhost:4173` から組み立てられるので、`docker/keycloak/realm.json` の client に redirect URI と post logout URI を追加する。

認証付きでスキャンする。
認証は browser-based authentication（`firefox-headless`）で、ログインは `http://localhost:4173/oauth2/authorization/web` から始め、`test-admin` を使う。
ログイン状態は `GET /api/missing` の poll で判定する（未認証なら 401、認証済みなら 404）。
ZAP の Firefox に `network.proxy.testing_localhost_is_secure_when_hijacked` を設定し、`Secure` の Cookie を `http://localhost` でも保存させる。
セッション管理は script にし、httpsender script が保存した `__Host-APP_SESSION` の値を ZAP の要求に付ける（ADR-119）。
`/logout` はスキャン範囲から外す。

どちらの plan も、ZAP の `openapi` job でコミット済みの `openapi/openapi.yaml` を取り込み、全 operation を `test-admin` で送ってから spider を動かす。
契約の `servers` は `/` なので、`targetUrl` で送り先を `http://localhost:4173` にする。
取り込んだ operation の数が契約の operation の数と違えば、業務 API の一部がスキャンの対象に入らないので、`openapi.urls.added` の統計の test（`==`）で plan を失敗させる。
`openapi.urls.added` は operation ごとに 1 つ数える。
5 つの path に 7 つの operation を持つ契約で、7 を数えることを実機で確かめた。
plan の値は `OPENAPI_OPERATIONS` と書き、`task scan-dast` が契約から数えた operation の数へ置き換える。
失敗は ZAP の `[取り込んだ数 != 契約の数]` の形で出る。
`task dast-openapi-count` が、plan の test が `==` と `OPENAPI_OPERATIONS` のままであることを検査する。
passive の plan も、取り込んだ POST、PUT、DELETE を送る。DB は使い捨てで、決済代行は WireMock なので、書き込みが起きても外へ影響しない。
取り込んだ operation に実在の ID を入れるため、`openapi` job の前の `requestor` job で注文、商品、所属の一覧を取得し、httpsender script（`valid-inputs.js`）が応答から実在の ID を保存する。
script は、パスのセグメントかクエリの値が変数名（`/api/v1/orders/orderId` の `orderId` など）と完全に一致するときだけ、保存した ID に置き換える。
active scan が同じ位置に入れる攻撃の入力は変数名と一致しないので、置き換えない。
所属の ID には MEMBER の利用者だけを選び、`test-admin` と唯一の ADMIN を所属の削除と変更の対象にしない。
同じ script は、更新系の要求のキーが無いか形式の正しいキーのときに、要求ごとに新しい `Idempotency-Key` を付ける。
active scan は同じキーのまま本文を変えて再送し、backend はそれを内容の違う再送として 400 で止めるためである。
形式の正しくないキーはそのまま送り、キーの検証への攻撃を残す。
script が保存する ID は変数名ごとに 1 件である。
更新系の要求がその対象を消すと、一覧を再取得するまで消えた ID を送り、404 や 422 になる。

`__Host-XSRF-TOKEN` Cookie の値を `X-XSRF-TOKEN` Header に写す httpsender script（`carry-host-cookies.js`）を作り、リポジトリで管理する。
スキャンの前に、認証した状態の `GET /api/missing` と `POST /api/missing` がどちらも 404 になることを確かめる。
POST が 403 なら script が働いていないので、タスクを失敗させる。

検出があってもタスクとジョブは失敗させない。
失敗させるのは、起動、ログイン、CSRF の前提確認、OpenAPI の取り込みの失敗のように、スキャンが成立しない場合に限る。
検出は SARIF で Code Scanning に送り、HTML と JSON のレポートを artifact に残す。
Informational の検出は SARIF から外して Code Scanning に送らず、artifact のレポートにだけ残す。
PR の passive scan のジョブは必須チェックにするが、保証するのは完走だけである。
検出を blocking に切り替える基準は決めず、検出が出たときに都度判断する。

ADR-014 で受容した差による指摘だけを `alertFilter` で除外し、除外ごとに理由と根拠の ADR をコメントで書く。
`X-Forwarded-Host` 関連の指摘は先回りして除外せず、出たときに調べる。

PR では、関連パスが変わったときに passive scan を実行する。
active scan は、週 1 回の `schedule` と `workflow_dispatch` で実行する。
schedule を使うのはこのリポジトリで初めてである。
active scan は時間がかかり、攻撃の通信を送るので、PR ごとには実行しない。
週 1 回の実行は、コードが変わらなくても、依存やイメージの更新による退行を捕まえる。
ジョブの失敗は GitHub の通常の失敗通知で気づく。

ZAP の Client Spider（`spiderClient` job）は、いまの plan に足さない。
passive と active のどちらの plan でも、探索は従来の spider、`requestor` job、`openapi` job だけにする。
業務 API は `openapi` job がすべて送り、画面の route はどれも同じ `index.html` を返すので、足しても探索の結果は変わらず、時間だけが増えるためである。
AJAX spider は、ZAP が Client Spider へ置き換えたので、検討の対象にしない。

ローカルと CI は同じタスク（`task scan-dast` と `task scan-dast-active`）を呼ぶ。
タスクは依存、backend、preview、ZAP を起動し、失敗したときも後片付けをする。
専用のポート（4173、18081、18082、5433、6380、8081）を使い、開始前に空いていることを確かめる。
18082 は ZAP 自身の proxy のポートで、ZAP の既定の 8080 は dev の Keycloak と衝突するので変える。
これらのポートは dev 環境と重ならないので、dev 環境と同時に実行できる。

## Consequences

### Positive

- ヘッダー、Cookie 属性、エラー応答の設定の退行を、実行時の挙動として PR ごとに検査できる。
- SPA の本番用 CSP と backend の応答を、本番と同じ同一オリジンの形で一度に検査できる。
- 認証と CSRF を通るので、active scan が認証の必要なパスと unsafe メソッドに届く。
- ローカルと CI が同じタスクなので、CI の結果を手元で再現できる。

### Negative

- schedule の実行の失敗通知は、cron を最後に編集した利用者に届く。
- 公開リポジトリでは、60 日間活動がないと GitHub が schedule の workflow を無効にする。
- CI の実行時間が増える（PR ごとの passive scan と、週 1 回の active scan）。
- ZAP のイメージの digest を更新し続ける必要がある。
- HTTP で動かすために出る指摘を除外するので、HTTP のときだけ現れる問題は見えない。
- ブラウザで SPA の route をたどらないので、client 側だけで起きる問題（DOM の注入、route ごとの CSP の違反）は DAST で見えない。

### Neutral

- dev の Keycloak は volume に realm を保持しているので、realm.json の変更を反映するには `task keycloak-reimport` が要る。
  DAST は使い捨ての Keycloak を使うので不要である。
- ログインがアプリの DB に利用者を作るため、DAST の環境でも backend の起動の前にマイグレーションを実行する。CI の DAST のジョブは JDK と Gradle を準備する。
- 業務 API の入口は OpenAPI の契約から渡す。
- Client Spider は、次のどれかが起きたら、足すかを改めて決める。
  - 生成した client を通さずに業務 API を呼ぶ（ADR-092 の `fetch` の禁止を緩める）。
  - 画面の path ごとに、`index.html` 以外の応答を返す。
  - OWASP PTK の規則を使う。
  - Client add-on が alpha でなくなる。
- push の trigger は置かない。
  PR の SARIF は PR に表示され、既定ブランチの Security タブは週 1 回の active scan（passive の検査も含む）で更新される。

## Alternatives Considered

### 選択肢1: backend 単体に zap-baseline.py を当てる

- **Description**：backend の `http://localhost:8080` を、ZAP の baseline スクリプトで検査する。
- **Pros**：設定が少なく、preview や認証の準備が要らない。
- **Cons**：SPA の CSP を検査できない。baseline スクリプトは SARIF を出力しない。

### 選択肢2: 未認証のスキャンだけにする

- **Description**：ログインせずにスキャンする。
- **Pros**：Keycloak と browser-based authentication の設定が要らない。
- **Cons**：ほとんどのパスが 401 か 302 になり、検査できる範囲がほぼない。

### 選択肢3: realm を変えずに `vp preview --port 5173` で起動する

- **Description**：realm に登録済みの 5173 で preview を起動する。
- **Pros**：realm.json を変えずに済む。
- **Cons**：dev server の 5173 と衝突し、dev 環境と同時に実行できない。

### 選択肢4: active scan を PR ごとに実行する

- **Description**：PR のたびに active scan まで行う。
- **Pros**：注入系の退行を PR の時点で見つけられる。
- **Cons**：時間がかかり、PR ごとに攻撃の通信を送る。

### 選択肢5: Medium 以上の検出でジョブを失敗させる

- **Description**：risk が Medium 以上の検出があれば、ジョブを失敗させる。
- **Pros**：検出が放置されにくい。
- **Cons**：まだ baseline がなく、何を受容するかを決める前にゲートにすると、検出の調査より除外の追加が先に進みやすい。

### 選択肢6: `zaproxy/action-af` を使う

- **Description**：ZAP の公式 GitHub Action で plan を実行する。
- **Pros**：ZAP の起動を action に任せられる。
- **Cons**：CI とローカルの手順が分かれ、CI が同じタスクを呼ぶ方針に反する。

### 選択肢7: CSRF の script を後回しにする

- **Description**：状態を変える業務 API が増えるまで、httpsender script を作らない。
- **Pros**：script とその前提確認を保守しなくて済む。
- **Cons**：unsafe メソッドのリクエストがすべて 403 になり、active scan がその先を検査できない。

### 選択肢8: Client Spider（`spiderClient` job）を従来の spider と併用する

- **Description**：`spiderClient` job を passive と active の plan に足し、ブラウザで SPA の画面をたどらせる。
- **Pros**：SPA の client 側の route を Client Map に載せられる。
  PTK の規則を使えるようになる。
- **Cons**：画面の route は同じ `index.html` を返すので、サーバーが受ける要求の応答は変わらない。
  測った 3 回で、Sites Tree のノードは増えなかった。
  Client add-on は alpha 版で、PR ごとの passive scan に 22 から 50 秒を足す。
  待ち時間とログアウトを避ける設定を、plan ごとに保守する。

### 選択肢9: Client Spider を週 1 回の active scan だけに足す

- **Description**：PR の passive scan には足さず、週 1 回の active scan の plan にだけ足す。
- **Pros**：PR の所要時間が増えない。
- **Cons**：測った範囲では増える URL がなく、active scan の攻撃の対象も変わらない。
  passive の plan と探索の内容が分かれる。

## References

- [ADR-007: セッションベース認証と OIDC Authorization Code + PKCE](ADR-007-session-based-auth-with-oidc-pkce.md)
- [ADR-014: SPA とバックエンドを同一オリジンで公開する](ADR-014-use-same-origin-spa-security-boundary.md)
- [ADR-017: トランクベース開発とリポジトリ保護を採用する](ADR-017-adopt-trunk-based-repository-governance.md)
- [ADR-024: Frontend API client生成にOrvalを採用する](ADR-024-adopt-orval-for-frontend-api-client.md)
- [ADR-092: frontend を Vite+ の workspace に分け、共有を packages/ui と packages/api に置く](ADR-092-split-frontend-into-vite-plus-workspace.md)
- [ADR-148: フロントエンドを S3 と CloudFront で配信し、配信の約束を一つのパッケージから Vite と CDK へ渡す](ADR-148-deliver-frontend-with-s3-and-cloudfront.md)
- [ZAP Browser Based Authentication](https://www.zaproxy.org/docs/desktop/addons/authentication-helper/browser-auth/)
- [ZAP Automation Framework Environment](https://www.zaproxy.org/docs/desktop/addons/automation-framework/environment/)
- [ZAP Verification Strategies](https://www.zaproxy.org/docs/desktop/start/features/authstrategies/)
- [ZAP Anti CSRF Handling](https://www.zaproxy.org/docs/desktop/start/features/anticsrf/)
- [ZAP Alert Filter Automation Framework Support](https://www.zaproxy.org/docs/desktop/addons/alert-filters/automation/)
- [ZAP SARIF JSON Report](https://www.zaproxy.org/docs/desktop/addons/report-generation/report-sarif-json/)
- [ZAP Automation Framework exitStatus Job](https://www.zaproxy.org/docs/desktop/addons/automation-framework/job-exitstatus/)
- [ZAP OpenAPI Automation Framework Support](https://www.zaproxy.org/docs/desktop/addons/openapi-support/automation/)
- [ZAP Automation Framework Statistics Job Test](https://www.zaproxy.org/docs/desktop/addons/automation-framework/test-stats/)
- [ZAP: Use the Client Spider for Modern Web Apps](https://www.zaproxy.org/blog/2026-07-06-client-spider-now-recommended/)
- [ZAP Client Side Integration - Automation Framework Support](https://www.zaproxy.org/docs/desktop/addons/client-side-integration/automation/)
- [ZAP Import/Export Automation Framework Support](https://www.zaproxy.org/docs/desktop/addons/import-export/automation/)

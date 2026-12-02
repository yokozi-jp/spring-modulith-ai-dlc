---
type: Reference
title: ブラウザのテレメトリの法務の確認の資料
description: 本番でブラウザのテレメトリを有効にする前の法務の確認に渡す資料。端末に保存する識別子、ブラウザが送る値、保存する値、送信先、保存先、保持期間と、EU の ePrivacy 指令と日本の電気通信事業法の外部送信規律について確認したいことをまとめる。法務の確認を受けるとき、転用先でブラウザのテレメトリを有効にするか決めるとき、フロントエンドのテレメトリに値を足すときに読む。
tags: [reference, observability, frontend, privacy, legal]
---

# ブラウザのテレメトリの法務の確認の資料

この資料は、ブラウザのテレメトリを本番で有効にする前に、法務の確認を受けるための事実をまとめる。 端末に保存する識別子は、`sessionStorage` の匿名の Faro session ID の一つだけで、Cookie と `localStorage` は使わない。 保存先に残す値は「[可観測性データの規約](conventions.md#collector-の-allowlist)」の allowlist が正本で、この資料はその写しである。 確認の結果は [#184](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/184) にコメントで残し、この資料には書かない。

## 前提

- ブラウザのテレメトリは既定で無効で、無効のビルドには SDK のコードが入らない（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。
- このリポジトリは転用する開発基盤なので、確認は対象の利用者と運営者が決まる転用先ごとに要りうる。 転用先が埋める項目は「[転用先が埋める項目](#転用先が埋める項目)」にある。
- 資料は 2026-12-02 の `main`（`a716b338`）の実装と設定から作った。 値を足すか変えたら、この資料を同じ変更で直し、確認をやり直すかを法務に問う。

## 集める目的

- ブラウザだけで起きる例外を見つけて直す。
- 画面の表示と操作の遅さ（Core Web Vitals の LCP、INP、CLS）を測る。
- CSP 違反の報告から、XSS の試みと CSP の設定の誤りに気づく。

広告、利用者の分析、利用者の特定には使わない。 利用者の操作（クリック、キー入力）、コンソールの出力、リソースの URL、画面の録画は集めない。

## 経路

1. ブラウザが、同一オリジンの `POST /collect`（例外、画面遷移、Web Vitals）と `POST /csp-report`（CSP 違反）へ送る。
2. 本番の入口（CDN か ALB と WAF）が、`Cookie`、`Authorization`、`Proxy-Authorization` を消して、受信専用の Collector（gateway）へ転送する。
3. gateway が、許可した値だけを残して CloudWatch Logs へ送る。

Spring Boot のアプリケーションは経路に入らない。 第三者の SaaS へは送らない。 本番の入口と gateway はまだなく、[#185](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/185) で作る。

## 端末に保存する識別子

| 置き場所         | キー                       | 値                                                                                          | 消えるとき                                                                                                       |
| ---------------- | -------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `sessionStorage` | `com.grafana.faro.session` | 10 文字の匿名の session ID、開始と最後の操作の時刻、標本化の有無、切り替える前の session ID | タブを閉じたとき。15 分の非操作か開始から 4 時間で新しい ID に替わる。ログアウトの送信前に消して新しい ID にする |

- session ID は SDK が乱数で作り、利用者 ID、認証の session（`__Host-APP_SESSION`）、氏名、メールアドレスに結び付けない。
- `sessionStorage` は同じタブの中だけで読めるので、タブや日をまたいで同じ利用者を追う ID にならない。 `localStorage` に置く persistent session は使わない（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md) の選択肢9）。
- テレメトリは Cookie を書かず、`/collect` へ Cookie を送らない（`credentials: "omit"`）。
- 値の出所は `@grafana/faro-web-sdk` 2.12.1 の session の管理（`STORAGE_KEY`、`SESSION_INACTIVITY_TIME`、`SESSION_EXPIRATION_TIME`）と、`frontend/apps/web/src/lib/telemetry.ts` の `resetTelemetrySession` である。

## ブラウザが送る値

### `/collect` の本文

ブラウザは送る前に `beforeSend`（`frontend/apps/web/src/lib/telemetry-sanitize.ts`）で値を縮約する。 一つの要求は一つの signal だけを持つ。

| signal     | 本文の値                                                                                                                                                                               |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| すべて     | アプリの名前、namespace、版、環境の名前、匿名の session ID、画面の route template（`/orders/$orderId/` の形で、実際の ID を含まない）                                                  |
| 例外       | 例外の型、メッセージ、stack frame（ファイル名、関数名、行、列）、時刻。メッセージと stack の URL は `[redacted-url]` に置き換え、同一オリジンの `/assets/<名前>.js` と行と列だけを残す |
| 画面遷移   | 遷移の前と後の route template、時刻                                                                                                                                                    |
| Web Vitals | LCP、INP、CLS のいずれか一つの値、時刻                                                                                                                                                 |

ブラウザの名前と版、OS、画面の生の URL、query、利用者の情報は、SDK が集めても `beforeSend` で本文から消す。

### `/collect` の HTTP の header と接続

| 値                                                            | 付ける者 | 内容                                                                                                               |
| ------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------ |
| IP アドレス                                                   | 接続     | 利用者の端末か、その手前の proxy の IP アドレス                                                                    |
| `User-Agent`、`Accept-Language`、Chromium の `Sec-CH-UA` など | ブラウザ | ブラウザ、版、OS、言語                                                                                             |
| `Referer`                                                     | ブラウザ | 画面の完全な URL。`Referrer-Policy: strict-origin-when-cross-origin` は同一オリジンの要求に path と query を付ける |
| `Origin`                                                      | ブラウザ | 配信の origin                                                                                                      |
| `x-faro-session-id`                                           | SDK      | 本文と同じ匿名の session ID                                                                                        |
| `Idempotency-Key`                                             | SDK      | 要求ごとの 20 文字の乱数                                                                                           |

Collector はこれらの header を保存しない。 入口（CDN、ALB、WAF）のアクセスログを有効にすると、そのログに IP アドレス、`User-Agent`、`Referer` が残りうる。

### `/csp-report` の本文

CSP 違反の報告は、アプリのコードではなくブラウザ自身が W3C の Reporting API で送る。 本文は違反ごとに次の値を持ち、ブラウザが決めるので縮約できない。

- 違反した画面の URL（`url`、`documentURL`）と `referrer`
- `user_agent`
- 止めた先の URL（`blockedURL`）、違反した directive、disposition、HTTP の status
- 違反したファイルと行と列（`sourceFile`、`lineNumber`、`columnNumber`）
- 適用中の CSP の全体（`originalPolicy`）

Reporting API は同一オリジンの報告に Cookie を付けるので、入口が `Cookie` を消してから gateway へ渡す（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md) の「本番の方針」）。 CSP に `'report-sample'` を付けないので、違反した DOM の文字列（`sample`）は空である。 入口と gateway には、`/collect` と同じく IP アドレスと `User-Agent` の header も届く。

## 保存する値

gateway は次の値だけを残し、それ以外を捨てる。 正本は「[可観測性データの規約](conventions.md#collector-の-allowlist)」と `docker/otel-collector/frontend.yaml` である。

| record     | 残す値                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 例外       | `exception.type`、`exception.message`、`exception.stacktrace`（任意）、`session.id`、`view.name`（検証済みの route template がある場合） |
| 画面遷移   | `view.name`、`session.id`                                                                                                                |
| Web Vitals | `measurement.type`、`measurement.name`、`measurement.value`、`view.name`、`session.id`                                                   |
| CSP 違反   | `csp.directive`、`csp.disposition`、`csp.blocked`（止めた先を origin か scheme かキーワードまで縮めた値）                                |

すべての record は、ほかに記録の時刻、`telemetry.signal`、固定の本文、resource 属性（`service.name`、`service.namespace`、`service.version`、`deployment.environment.name`）を持つ。

- IP アドレス、`User-Agent`、`Referer`、Cookie、画面の生の URL、CSP の報告の文書の URL と `referrer` と `user_agent` は保存しない。
- session ID は形式（`^[a-km-zA-HJ-NP-Z0-9]{10}$`）に合うものだけを残し、合わない record を捨てる。
- route template は allowlist に載る値だけを残す。
- 例外のメッセージには、例外を記録する以上、個人データが混ざりうる。 保存先のデータ保護ポリシーで検知し、表示時にマスクする（[ADR-015](../adr/ADR-015-structure-and-protect-observability-data.md)）。

## 送信先、保存先、保持期間

| 置き場所                                 | 持つ値                                                                                          | 保持期間           | 決まっているか                                                                                                                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 本番の入口（CDN か ALB と WAF）          | 要求の全体（転送のあいだだけ）。アクセスログを有効にすれば IP アドレス、`User-Agent`、`Referer` | アクセスログは未定 | #185 で決める                                                                                                                                                                      |
| gateway の Collector                     | 要求の全体（処理のあいだだけ）                                                                  | 保存しない         | 決まっている                                                                                                                                                                       |
| CloudWatch Logs のアプリのロググループ   | 「保存する値」の値                                                                              | 30 日で自動削除    | 決まっている（[可観測性データの規約](conventions.md#保持とアクセス)）                                                                                                              |
| CloudWatch Logs の標準出力のロググループ | gateway が処理に失敗した要求の本文の全体（faro receiver が ERROR で出す）                       | 30 日で自動削除    | 保持期間は決まっている。gateway の標準出力をこのロググループへ送ることは #185 で作る（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md) の Negative） |

- 閲覧は運用担当者と障害対応者に限り、閲覧を監査する。 マスクを外して読む権限は障害対応者に限る（[可観測性データの規約](conventions.md#保持とアクセス)）。
- 本番の保存先は、保持期限による削除と緊急削除を確かめるまで使わない（[ADR-015](../adr/ADR-015-structure-and-protect-observability-data.md)、#185）。
- 標準出力のロググループに残る本文は、ブラウザで縮約した後の `/collect` の本文か、ブラウザが送った CSP の報告の全体である。

## 確認したいこと

### EU の ePrivacy 指令

ePrivacy 指令の第 5 条第 3 項は、端末への情報の保存と、端末に保存された情報の読み取りに同意を求め、通信の伝送だけのためか、利用者が明示的に求めたサービスの提供に厳密に必要な場合を除く。 EDPB の [Guidelines 2/2023](https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-22023-technical-scope-art-53-eprivacy-directive_en) は、この条項が及ぶ技術の範囲を示す。

1. EU の利用者を対象にするか（転用先が答える）。
2. `sessionStorage` への session ID の保存と読み取り、SDK によるブラウザの性能の値の読み取りと送信は、第 5 条第 3 項の対象か。
3. 対象なら、例外の検知と表示の遅さの計測は「厳密に必要」の例外に当たるか。
4. 例外に当たらず同意が要るなら、同意の前に SDK を読み込まない形でよいか（今の実装はビルドの定数だけで有効と無効を決め、同意を見ない）。
5. CSP 違反の報告は、ブラウザ自身が送り、端末に識別子を保存しない。これも同じ判断の対象か。

### 日本の電気通信事業法の外部送信規律

外部送信規律（第 27 条の 12）は、電気通信事業を営む者のうち、施行規則第 22 条の 2 の 27 の役務を提供する者に適用する（[総務省の外部送信規律 FAQ](https://www.soumu.go.jp/main_sosiki/joho_tsusin/d_syohi/gaibusoushin_kiritsu_00002.html) の 1-8、1-9）。 同じ FAQ の 1-16 は、運営者自身のサーバへの送信も規律の対象に含むとする。 6-2 は、運営者に送る情報を原則として「真に必要な情報」とする一方、一般の利用者が送信を通常想定できない情報と、通常想定できない目的で使う情報を除く。

1. 転用先のサービスは電気通信事業に当たるか、当たるなら施行規則第 22 条の 2 の 27 のどの号に当たるか（FAQ の 1-12、1-13 は、自社の商品を売るサイトを電気通信事業に当たらないとする）。
2. 当たる場合、`/collect` と `/csp-report` への送信は、運営者自身の gateway への送信として「真に必要な情報」に当たるか。 特に、例外と表示の遅さの計測と、ブラウザが付ける IP アドレス、`User-Agent`、`Referer` は、FAQ の 6-2 の※2 に当たるか。
3. CloudWatch（AWS）は送信先に当たるか。ブラウザは AWS へ直接送らず、運営者の gateway が送る。
4. 2 で「真に必要な情報」に当たらない場合、公表か通知で示す項目（送る情報の内容、送信先の名称、利用目的など）を、この資料の表から作ってよいか。

## 転用先が埋める項目

- 運営者の名前と、対象の利用者の国と地域
- 電気通信事業の届出の有無と、提供する役務
- 本番の入口の製品（CloudFront、ALB、WAF）と、アクセスログの有無と保持期間
- CloudWatch の AWS のリージョン
- 有効にする環境と、`samplingRate`（今は 1。#185 で決める）
- route template の allowlist に足した画面と、その path に入る値

## 確認の後

- 確認の結果の要旨、確認した日、相手を [#184](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/184) にコメントする。
- 実装を変える必要があれば、別の Issue にする（同意の前に SDK を読み込まない、`/collect` の `Referer` を送らない、など）。

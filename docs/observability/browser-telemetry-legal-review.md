---
type: Reference
title: ブラウザのテレメトリの法務の確認の資料
description: 本番でブラウザのテレメトリを有効にする前の法務の確認に渡す資料。端末に保存する識別子、ブラウザが送る値、保存する値、送信先、保存先、保持期間と、EU の ePrivacy 指令と日本の電気通信事業法の外部送信規律について確認したいことをまとめる。法務の確認を受けるとき、転用先でブラウザのテレメトリを有効にするか決めるときに読む。
tags: [reference, observability, frontend, privacy, legal]
---

# ブラウザのテレメトリの法務の確認の資料

この資料は、ブラウザのテレメトリを本番で有効にする前に、法務の確認を受けるための事実をまとめる。
端末に残す識別子は、`sessionStorage` の匿名の Faro session ID の一つだけである。
保存先に残す値は「[可観測性データの規約](conventions.md#collector-の-allowlist)」の allowlist が正本で、この資料の「保存する値」はその写しである。
法務の確認は、運営者と対象の利用者が決まる転用先が受ける。
このリポジトリには運営者も利用者もいないので、ここでは確認しない（[#184](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/184)）。

## 前提

- `/collect` へ送る SDK は既定で無効で、無効のビルドには SDK のコードが入らない（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。
- CSP 違反の報告は、この切り替えに従わない。
  配信点が CSP の `report-to` と `Reporting-Endpoints` を常に付けるので、`/csp-report` の受け口ができればブラウザは報告を送る（[ビルドと配信](../frontend/build-and-delivery.md)）。
- 転用先が埋める項目は「[転用先が埋める項目](#転用先が埋める項目)」にある。
- 値を足すか変えたら、この資料を同じ変更で直し、確認をやり直すかを法務に問う。

## 集める目的

- ブラウザだけで起きる例外を見つけて直す。
- 画面の表示と操作の遅さ（Core Web Vitals の LCP、INP、CLS）を測る。
- CSP 違反の報告から、XSS の試みと CSP の設定の誤りに気づく。

広告、利用者の分析、利用者の特定には使わない。
利用者の操作（クリック、キー入力）、コンソールの出力、リソースの URL、画面の録画は集めない。

## 経路

1. ブラウザが、同一オリジンの `POST /collect`（例外、画面遷移、Web Vitals）と `POST /csp-report`（CSP 違反）へ送る。
2. 本番の入口（CDN か ALB と WAF）が、`Cookie`、`Authorization`、`Proxy-Authorization` を消して、受信専用の Collector（gateway）へ転送する。
3. gateway が、許可した値だけを残して CloudWatch Logs へ送る。

Spring Boot のアプリケーションは経路に入らない。
第三者の SaaS へは送らない。
本番の入口と gateway はまだなく、[#185](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/185) で作る。

## 端末に保存する識別子

| 置き場所         | キー                       | 値                                                                                          | 消えるとき                                                                                                       |
| ---------------- | -------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `sessionStorage` | `com.grafana.faro.session` | 10 文字の匿名の session ID、開始と最後の操作の時刻、標本化の有無、切り替える前の session ID | タブを閉じたとき。15 分の非操作か開始から 4 時間で新しい ID に替わる。ログアウトの送信前に消して新しい ID にする |

- session ID は SDK が乱数で作り、利用者 ID、認証の session（`__Host-APP_SESSION`）、氏名、メールアドレスに結び付けない。
- `sessionStorage` の値はタブごとにあり、ブラウザを閉じると消える。
  タブの複製、そのタブから `window.open` で開いたタブ、閉じたタブの復元には引き継がれうる。
  `localStorage` に置く persistent session は使わない（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md) の選択肢9）。
- SDK は読み込みのときに、storage が使えるかを確かめるため、`localStorage` と `sessionStorage` に `__faro_storage_test__` を書いてすぐ消す。
- テレメトリは Cookie を書かず、`/collect` へ Cookie を送らない（`credentials: "omit"`）。
- 値の出所は `@grafana/faro-web-sdk` 2.12.1 の session の管理（`STORAGE_KEY`、`SESSION_INACTIVITY_TIME`、`SESSION_EXPIRATION_TIME`）と `isWebStorageAvailable`、`frontend/apps/web/src/lib/telemetry.ts` の `resetTelemetrySession` である。

## ブラウザが送る値

### `/collect` の本文

ブラウザは送る前に `beforeSend`（`frontend/apps/web/src/lib/telemetry-sanitize.ts`）で値を縮約する。
一つの要求は一つの signal だけを持つ。

| signal     | 本文の値                                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| すべて     | アプリの名前、namespace、版、環境の名前、匿名の session ID、画面の route template（`/orders/$orderId/` の形で、実際の ID を含まない） |
| 例外       | 例外の型、メッセージ、stack frame（ファイル名、関数名、行、列）、`Error.cause` を文字列にした値、時刻                                 |
| 画面遷移   | 遷移の前と後の route template、時刻                                                                                                   |
| Web Vitals | LCP、INP、CLS のいずれか一つの値、時刻                                                                                                |

- 例外の値に含まれる URL は `[redacted-url]` に置き換え、同一オリジンの `/assets/<名前>.js` と行と列だけを残す。
  URL のほかの文字列は縮約しない。
- ブラウザの名前と版、OS、画面の生の URL、query、利用者の情報は、SDK が集めても `beforeSend` で本文から消す。

### HTTP の header と接続

| 値                                                            | `/collect` | `/csp-report`              | 内容                                                                                                               |
| ------------------------------------------------------------- | ---------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| IP アドレス                                                   | 届く       | 届く                       | 利用者の端末か、その手前の proxy の IP アドレス                                                                    |
| `User-Agent`、`Accept-Language`、Chromium の `Sec-CH-UA` など | 届く       | 届く                       | ブラウザ、版、OS、言語                                                                                             |
| `Cookie`                                                      | 送らない   | ブラウザが付け、入口が消す | 認証の session                                                                                                     |
| `Referer`                                                     | 届く       | 本文の `referrer` に入る   | 画面の完全な URL。`Referrer-Policy: strict-origin-when-cross-origin` は同一オリジンの要求に path と query を付ける |
| `Origin`                                                      | 届く       | 届く                       | 配信の origin                                                                                                      |
| `x-faro-session-id`                                           | 届く       | なし                       | 本文と同じ匿名の session ID                                                                                        |
| `Idempotency-Key`                                             | 届く       | なし                       | 要求ごとの 20 文字の乱数                                                                                           |

Collector はこれらの header を保存しない。
入口（CDN、ALB、WAF）のアクセスログを有効にすると、そのログに IP アドレス、`User-Agent`、`Referer` が残りうる。

### `/csp-report` の本文

CSP 違反の報告は、アプリのコードではなくブラウザ自身が W3C の Reporting API で送る。
本文は違反ごとに次の値を持ち、ブラウザが決めるので縮約できない。

- 違反した画面の URL（`url`、`documentURL`）と `referrer`
- `user_agent`
- 止めた先の URL（`blockedURL`）、違反した directive、disposition、HTTP の status
- 違反したファイルと行と列（`sourceFile`、`lineNumber`、`columnNumber`）
- 適用中の CSP の全体（`originalPolicy`）

CSP に `'report-sample'` を付けないので、違反した DOM の文字列（`sample`）は空である。

## 保存する値

gateway は次の値だけを残し、それ以外を捨てる。
正本は「[可観測性データの規約](conventions.md#collector-の-allowlist)」と `docker/otel-collector/frontend.yaml` である。

| record     | 残す値                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 例外       | `exception.type`、`exception.message`、`exception.stacktrace`（任意）、`session.id`、`view.name`（検証済みの route template がある場合） |
| 画面遷移   | `view.name`、`session.id`                                                                                                                |
| Web Vitals | `measurement.type`、`measurement.name`、`measurement.value`、`view.name`、`session.id`                                                   |
| CSP 違反   | `csp.directive`、`csp.disposition`、`csp.blocked`（止めた先を origin か scheme かキーワードまで縮めた値）                                |

すべての record は、ほかに記録の時刻、`telemetry.signal`、固定の本文、resource 属性（`service.name`、`service.namespace`、`service.version`、`deployment.environment.name`）を持つ。

- IP アドレス、header、`Error.cause`、画面の生の URL、CSP の報告の文書の URL と `referrer` と `user_agent` は保存しない。
- session ID は形式（`^[a-km-zA-HJ-NP-Z0-9]{10}$`）に合うものだけを残し、合わない record を捨てる。
- route template は allowlist に載る値だけを残す。
- 例外のメッセージには、例外を記録する以上、個人データが混ざりうる。
  保存先のデータ保護ポリシーで検知し、表示時にマスクする（[ADR-015](../adr/ADR-015-structure-and-protect-observability-data.md)）。

## 送信先、保存先、保持期間

| 置き場所                                 | 持つ値                                                                                           | 保持期間                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------ |
| 本番の入口（CDN か ALB と WAF）          | 転送のあいだの要求の全体。アクセスログを有効にすれば IP アドレス、`User-Agent`、`Referer`        | アクセスログは未定（#185）                 |
| gateway の Collector                     | 処理のあいだの要求の全体                                                                         | 自身では保存しない。下の標準出力の行を見る |
| CloudWatch Logs のアプリのロググループ   | 「保存する値」の値                                                                               | 30 日で自動削除                            |
| CloudWatch Logs の標準出力のロググループ | faro receiver が処理に失敗した要求と、`memory_limiter` が拒否した要求の、`/collect` の本文の全体 | 30 日で自動削除                            |

- 保持期間と閲覧の制限は「[可観測性データの規約](conventions.md#保持とアクセス)」が正本である。
  閲覧は運用担当者と障害対応者に限り、閲覧を監査し、マスクを外して読む権限は障害対応者に限る。
- 標準出力のロググループの本文は、正規のブラウザから届けば `beforeSend` で縮約した後の値である。
  `/collect` は認証がないので、縮約していない本文を誰でも送れる。
- gateway の標準出力をロググループへ送り、テレメトリと同じ保持と閲覧の扱いにすることは #185 で作る（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md) の Negative）。
- 本番の保存先は、保持期限による削除と緊急削除を確かめるまで使わない（[ADR-015](../adr/ADR-015-structure-and-protect-observability-data.md)、#185）。

## 一次資料で調べたこと

法務の確認の出発点として、#184 で一次資料を調べた結果をまとめる。
法務の判断ではない。

- EU の ePrivacy 指令
  - EDPB の Guidelines 2/2023 は、端末の storage に置いた情報やそこから作った値が端末の外へ出れば第 5 条第 3 項が及ぶとし（第 44 段落）、JavaScript でブラウザの情報を集めることを対象とする（第 33 段落）。
  - 情報が個人データでなくても、運営者自身へ送るだけでも、対象から外れない（同第 7 段落から第 12 段落、第 15 段落）。
  - 29 条作業部会の WP194 は、運営者自身のアクセス解析を同意の例外に含めない（§4.3）。
  - CNIL は計測を同意なしで認めるが、匿名の統計だけを作ることなどを条件にする。session ID ごとに例外を保存してデバッグに使う形は、この条件に合わない。
  - ePrivacy 規則の案は 2025 年に撤回された。
  - EU の利用者を対象にする転用先は、同意の前に SDK を読み込まない仕組みが要る見込みが高い（推論）。
- 日本の外部送信規律
  - 自社の業務の手段として運営するサイトと、閉じた LAN の業務システムは対象外である（FAQ の 1-12、1-13、2-10）。
  - 対象になっても同意は要らず、送る情報、送信先、利用目的の公表で足りる（施行規則第 22 条の 2 の 29）。
  - エラーのログと性能の計測が「真に必要な情報」に当たる例は、FAQ と解説にない。
- 日本の個人情報保護法
  - Cookie などの端末の識別子は、通常は個人関連情報である（個人情報保護委員会の Q&A 8-1）。
  - クラウドの事業者が個人データを扱わない契約なら、保存は提供に当たらない（Q&A 7-53）。
    ただし、保存する値が個人データなら、事業者とサーバのある国の名前を本人が知りうる状態に置く（Q&A 10-25）。
  - `sessionStorage` への保存に同意を求める規定は見つからなかった。

CSP 違反の報告が `FRONTEND_OTEL_ENABLED` に従わない件は [#863](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/863) で扱う。

## 確認したいこと

### EU の ePrivacy 指令

ePrivacy 指令の第 5 条第 3 項は、端末への情報の保存と、端末に保存された情報の読み取りに同意を求め、通信の伝送だけのためか、利用者が明示的に求めたサービスの提供に厳密に必要な場合を除く。
EDPB の [Guidelines 2/2023](https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-22023-technical-scope-art-53-eprivacy-directive_en) は、この条項が及ぶ技術の範囲を示す。

1. EU の利用者を対象にするか（転用先が答える）。
2. `sessionStorage` への session ID の保存と読み取り、storage の確認の書き込み、SDK によるブラウザの性能の値の読み取りと送信は、第 5 条第 3 項の対象か。
3. 対象なら、例外の検知と表示の遅さの計測は「厳密に必要」の例外に当たるか。
4. 例外に当たらず同意が要るなら、同意の前に SDK を読み込まない形でよいか。
   今の実装はビルドの定数だけで有効と無効を決め、同意を見ない。
5. CSP 違反の報告は、ブラウザ自身が送り、端末に識別子を保存しない。
   これも同じ判断の対象か。
   対象なら、報告をビルドの定数か同意で止める必要があるか。

### 日本の電気通信事業法の外部送信規律

外部送信規律（第 27 条の 12）は、電気通信事業を営む者のうち、施行規則第 22 条の 2 の 27 の役務をブラウザやアプリケーションを通じて提供する者に適用する（[総務省の外部送信規律 FAQ](https://www.soumu.go.jp/main_sosiki/joho_tsusin/d_syohi/gaibusoushin_kiritsu_00002.html) の 1-8、1-9）。
同じ FAQ の 1-15 は、規律の「利用者に関する情報」を端末に記録された情報とし、1-16 は、運営者自身のサーバへの送信も規律の対象に含むとする。
6-2 は、運営者に送る情報を原則として「真に必要な情報」とする一方、一般の利用者が送信を通常想定できない情報と、通常想定できない目的で使う情報を除く。

1. 転用先のサービスは電気通信事業に当たるか、当たるなら施行規則第 22 条の 2 の 27 のどの号に当たるか。
   FAQ の 1-12、1-13 は、小売業者が本来の業務の手段として自社のサイトで商品を売る場合を、電気通信事業に当たらないとする。
2. 送る値（session ID、例外、画面の route template、Web Vitals、ブラウザが付ける IP アドレス、`User-Agent`、`Referer`）は、1-15 の「利用者に関する情報」に当たるか。
3. 当たる場合、`/collect` と `/csp-report` への送信は、運営者自身の gateway への送信として「真に必要な情報」に当たるか、6-2 の※2 に当たるか。
4. CloudWatch（AWS）は送信先に当たるか。
   ブラウザは AWS へ直接送らず、運営者の gateway が送る。
5. 3 で「真に必要な情報」に当たらない場合、公表か通知で示す項目（送る情報の内容、送信先の名称、利用目的など）を、この資料の表から作ってよいか。

## 転用先が埋める項目

- 運営者の名前と、対象の利用者の国と地域
- 電気通信事業の届出の有無と、提供する役務
- 本番の入口の製品（CloudFront、ALB、WAF）と、アクセスログの有無と保持期間
- CloudWatch の AWS のリージョン
- SDK を有効にする環境と、`samplingRate`（今は 1 で、#185 で決める）
- route template の allowlist に足した画面と、その path に入る値

## 確認の後

- 転用先は、確認の結果の要旨、確認した日、相手を、転用先のリポジトリに残す。
- 実装を変える必要があれば、転用先で直す（同意の前に SDK を読み込まない、`/collect` の `Referer` を送らない、など）。

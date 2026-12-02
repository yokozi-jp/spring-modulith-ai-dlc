---
type: ADR
title: 'ADR-068: ブラウザのテレメトリを Faro Web SDK で集め、同一オリジンの /collect から Collector へ送る'
description: ブラウザの例外などのテレメトリを Faro Web SDK で集め、同一オリジンの /collect から既存の OpenTelemetry Collector の faro receiver へ送り、フロントエンド用の pipeline で許可した値だけを残す決定。本番の方針と、ua-parser-js 1.0.41 を pnpm trust policy の例外にすることも含む。
tags: [adr, observability, frontend, opentelemetry, security]
---

# ADR-068: ブラウザのテレメトリを Faro Web SDK で集め、同一オリジンの /collect から Collector へ送る

## Status

Proposed

## Date

2026-10-06

## Context

フロントエンドの開発者と運用担当者は、利用者のブラウザで起きた問題を観測できない。
バックエンドは OpenTelemetry でログ、トレース、メトリクスを Collector へ送り、ローカルでは otel-lgtm（Grafana）で見られる。
一方、フロントエンドは何も送っていないので、ブラウザだけで起きる例外、画面の遅さ、CSP 違反に気付けない。

このリポジトリは、複数のプロジェクトへ転用する開発基盤である（[ADR-015](ADR-015-structure-and-protect-observability-data.md)）。
転用先が本番の保存先を選び直せる形で、収集と保護の仕組みを用意する必要がある。
既存の判断として、次の制約がある。

- 可観測性データの出口は Collector の一つに保ち、Collector の allowlist で値を絞る（[ADR-015](ADR-015-structure-and-protect-observability-data.md)）。
- SPA と API は同一オリジンに置き、CSP は `connect-src 'self'` である（[ADR-014](ADR-014-use-same-origin-spa-security-boundary.md)）。
- フロントエンドにトップレベルの汎用の `shared` を作らない（[ADR-032](ADR-032-organize-frontend-by-business-feature.md)）。
- 本番の保存先は CloudWatch である（[ADR-043](ADR-043-send-production-telemetry-to-cloudwatch-via-otel-collector.md)）。

ブラウザの計装には成熟した標準がない。
OpenTelemetry 公式は、ブラウザの計装を experimental で、ほぼ仕様がないとしている。
Faro の形式を受ける contrib の `faroreceiver` は、Collector 0.161.0 で alpha（logs、traces）である。

ブラウザの trace（API 呼び出しの span と `traceparent`）は、#151 で入れたあと #421 で外した。
理由は次の 3 つである。

- 標準が実験的である。`@grafana/faro-web-tracing` 2.12.1 は、`@opentelemetry/*` の 0.x 系（0.222）を含む 10 個のパッケージに依存する。
- バックエンドの sampling が効かなくなる。
  Spring Boot の sampler は `parentBased(traceIdRatioBased(...))` である。
  ブラウザは sampled flag を 1 にして送るので、画面からの要求は `MANAGEMENT_TRACING_SAMPLING_PROBABILITY` を下げても全部記録される。
  本番で量を減らすには tail sampling が要り、同じ trace の span を 1 か所の Collector に集める必要がある。
  ブラウザの span は受信専用の Collector に、バックエンドの span は各サイドカーに届くので、振り分けの層がもう一段要る。
- 残る情報が少ない。Collector で伏せた後のブラウザの span には、固定の名前、HTTP の method と status、時刻、trace ID と親子関係だけが残る。どの画面のどの API かは、バックエンドの span で知る。

このリポジトリは、標準的な Web アプリのほぼすべてが本番で使うものだけを作る。
tail sampling と Collector の振り分けの層は、必要になったプロジェクトが足す。
外しても、バックエンドの trace（API から SQL まで）と、Problem Details の `traceId` での問い合わせは残る（[ADR-117](ADR-117-add-trace-id-and-omit-instance-in-problem-details.md)）。
失うのは、ブラウザから見た所要時間（通信、TLS、CDN、待ち時間を含む）と、画面からの 1 本のつながりである。

CSP 違反の報告は、XSS の試みや CSP の設定の誤りに気づくための Web 標準の仕組みなので、集め続ける。
MDN は Reporting API の `report-to` を推奨し、新しい方針は report-only で試すよう勧めている（[MDN CSP](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP)）。

残す属性は、#422 で止めた先（`blockedURL` を縮約した `csp.blocked`）までに減らした。
`code.file.path`、`code.line.number`、`code.column.number` は捨てる。

- 止めた先は残す。
  CSP の報告には、ブラウザの拡張機能が起こす違反が混ざることがある。
  止めた先の scheme（`chrome-extension:` など）や origin がないと、攻撃や自分の設定の誤りと、拡張機能の雑音を分けられない。
- ファイルと行と列は捨てる。
  インラインのスクリプトを足して壊したときに役立つが、開発環境のブラウザのコンソールにも同じ違反が出るので、開発時に見つけられる。
  残すには、`documentURL` と `sourceFile` の origin を比べる OTTL の 6 文と、その検査の fixture が要る。

ブラウザの受け口を、バックエンドの設定と同じファイルに置くと、本番のサイドカーも使わない faro receiver と `webhook_event` receiver を起動する。
OpenTelemetry の「使う component だけを置く」（[Configuration best practices](https://opentelemetry.io/docs/security/config-best-practices/)）にも合わない。
そこで、バックエンドの OTLP を受ける共通の設定（`config.yaml`）と、ブラウザの受け口の設定（`frontend.yaml`）に分ける。
ブラウザのトレースを外した（#421）ので、gateway に tail sampling は要らず、分けるのは設定のファイルだけで足りる。
Collector の置き方は、バックエンドを各タスクのサイドカー、ブラウザを受信専用の Collector（gateway）で受ける形のままにする。

本番で有効にする前の法務の確認は、当初このリポジトリで受ける条件にしていた。
しかし、ePrivacy 指令と外部送信規律が適用されるかは、運営者の事業と対象の利用者で決まり、このリポジトリにはどちらもない（#184）。
そこで、このリポジトリは確認に使う資料を持ち、確認そのものは転用先が受ける形に改めた。

CSP 違反の報告は、当初 `FRONTEND_OTEL_ENABLED` と関係なく配信点が `report-to` を付けていた。
報告には画面の URL、`referrer`、`user_agent` が入るので、受け口ができた時点で、転用先が有効にしていなくても利用者のデータが届き始める（#863）。
EU の ePrivacy 指令でこの報告が同意の対象になるかを直接扱った一次資料はなく、転用先の判断を経ずに送る理由はない。
そこで、報告も同じ切り替えに従わせる。

過去に Grafana Faro を採る ADR 案を ADR-009 の番号で起票したことがある。
その案は、次の点で現在の構成と合わないので、この ADR で置き換える。

- 本番の保存先を未決としている（ADR-043 と矛盾する）。
- Grafana Alloy を追加している（ADR-015 の出口の一本化と矛盾する）。
- `shared/observability` に置いている（ADR-032 と矛盾する）。
- `@grafana/faro-react` のルーター計装を前提にしている。
- ADR-009 の番号がすでに使われている。

## Decision

ブラウザのテレメトリを Grafana Faro Web SDK で集め、同一オリジンの `/collect` から既存の Collector の `faro` receiver へ送る。
方針の全体は #149 に、その最初の段階は #150 にある。

### 経路と Collector

- ローカルでは、ブラウザの `POST /collect` を Vite の proxy が Collector の faro receiver（ホストの `127.0.0.1` に公開）へ転送する。
- Spring Boot はテレメトリの経路に入らない。
  認証のない利用者のブラウザから届く大量の入力を業務アプリで受けると、アプリの負荷と攻撃面が増えるためである。
- 受け口を同一オリジンに置くので、CORS の設定も CSP の `connect-src` の変更も要らない。
- Grafana Alloy は入れず、出口を既存の Collector の一つに保つ。
- フロントエンド用の pipeline（`logs/frontend`、processor は `transform/frontend_logs`）を、バックエンド用と分ける。
  バックエンドのログ属性の allowlist はそのまま残す。
- ブラウザの trace は送らない。faro receiver に traces の pipeline を置かず、`/collect` に span が届いても捨てる。
  バックエンドの `traces` pipeline に、この ADR では processor を足さない（送信の URL の属性は [ADR-140](ADR-140-drop-query-from-outbound-http-spans-at-source-and-collector.md) が扱う）。

faroreceiver はブラウザ、ページ、セッションなどのメタデータをログの本文（logfmt）に入れるので、属性の `keep_keys` だけでは保護できない。
そのため、フロントエンドの pipeline は検証、filter、正規化の三段で本文を処理する。
例外、`view_changed`、LCP、INP、CLS の必須値と型を検証し、10 文字の匿名 session ID と `/` または `/logged-out` の route template を持つ record だけを通す。
route template の allowlist は Collector の設定の 1 か所だけに書き、`routeTree.gen.ts` との不一致は Task の検査で失敗させる。
本文は signal ごとに `Browser exception`、`Browser view`、`Browser web vital` のいずれかへ固定する。
Web Vitals は LCP、INP、CLS の主値を一つだけ残し、delta と attribution を含む付加情報を捨てる。

画面に対応する URL は TanStack Router が解決した route template だけを残す。
例外メッセージと stacktrace の絶対 URL と相対 URL は、scheme、path、query、fragment を含む token 全体を `[redacted-url]` に置き換える。
例外として、同一オリジンのビルドのファイル名（`/assets/<名前>.js`）に行と列が続く stack frame は、origin を落とした path と行と列を残す。
Vite が付ける hash 付きのファイル名は秘密を含まず、本番の方針の source map で元の位置へ戻すのに要るためである。
query か fragment を持つ URL は、ファイル名が一致しても token 全体を置き換える。
ブラウザと Collector の両方で縮約し、実際の ID を推測して一部だけ加工する方式は使わない。

### SDK とセッション

- 入れるのは `@grafana/faro-web-sdk` だけにし、exact version に固定する。
  `@grafana/faro-react` は入れない。
- `getWebInstrumentations()` の既定は使わず、Session、View、Errors、WebVitals の順で明示的に有効にする。
  Console、Performance、UserAction、Frustration、Navigation、CSP は無効のままにする。
- batching は無効にし、一つの signal を一つの HTTP envelope で送る。
  Faro 2.12.1 の公開 API に flush の完了待ちがないため、session の切替前後を同じ envelope に混ぜないことを優先する。
- 画面遷移は、TanStack Router の遷移の完了時に最後の match の `fullPath` を View として通知する。
  生の location、path parameter、query、fragment は読まない。
- SDK を呼ぶコードは `frontend/src/lib/telemetry.ts` の 1 ファイルにまとめ、初期化は composition root の `main.tsx` で行う。
  SDK に依存しない `beforeSend` の縮約は `frontend/src/lib/telemetry-sanitize.ts` に分け、`telemetry.ts` だけが呼ぶ。
  feature と route と component から SDK を呼ばない。
- `traceparent` は付けず、ブラウザの span は作らない。
  `TracingInstrumentation` を入れないので、fetch と XHR は計装されない。
- Session instrumentation の `samplingRate=1` にする。
  ブラウザの送信量の調整は、本番の入口と合わせて #185 で決める。
- session は `persistent=false` とし、Faro の volatile session を `sessionStorage` に保持する。
  15 分の非操作または開始から 4 時間で切り替える。
- ログアウトの native submit より前に送信を pause し、SDK の `genShortID` で 10 文字の匿名 ID を作って `setSession` した後で送信を再開する。
  切替に失敗した場合は pause のままにし、旧 session ID へ新しい signal を追加しない。
- session ID は利用者 ID、認証 session、`APP_SESSION`、氏名、メールアドレスへ結び付けない。
- 送信の失敗や受け口の停止でアプリを止めず、SDK の初期化を待たずに描画を始める。
- Cookie を Collector へ送らない（`credentials: "omit"`）。

有効にするかはビルド時の定数（ルートの `.env` の `FRONTEND_OTEL_ENABLED`）で決め、既定は無効にする。
同じ値で CSP 違反の報告も切り替える（「CSP 違反の報告」）。
無効のビルドでは `import()` の分岐ごと消え、bundle に SDK のコードが入らない。

### 名前と resource 属性

- バックエンドとフロントエンドの両方に `service.namespace=demo` を付け、`service.name` を `demo-api` と `demo-web` にする。
  namespace を見ない保存先（X-Ray は `service.name` で表示する）でも区別できるよう、名前にも namespace を含める。
- 値の正本はルートの `.env` に置き、namespace は両方が同じ `OTEL_SERVICE_NAMESPACE` を読む。
- `service.version`（フロントエンドは `version.txt`、バックエンドは `spring.application.version`）と `deployment.environment.name` を付ける。

### CSP 違反の報告

W3C の Reporting API（`Reporting-Endpoints` と CSP の `report-to`）で、ブラウザ自身が同一オリジンの `/csp-report` へ送り、Collector の `webhook_event` receiver で受ける。
Faro の CSP の計装には切り替えない。
Issue #153 の検証で、Chromium が送る `application/reports+json` の本文が、そのまま 1 件のログの本文として `webhook_event` に届き、OTTL の `ParseJSON` で解析できることを確かめたためである。
Faro の CSP の計装は無効のままにし、二重に送らない。

- 報告は `FRONTEND_OTEL_ENABLED` に従い、`true` のときだけ配信点が CSP の `report-to` と `Reporting-Endpoints` を付ける（[可観測性データの規約](../observability/conventions.md#発生源で渡さない値)）。

- endpoint の名前は `csp-endpoint` にし、`default` にしない。
  Reporting API は deprecation、intervention、crash の報告を `default` の endpoint にだけ送るので、CSP 以外の報告はブラウザから送られない。
  Collector も `csp-violation` 以外の型を捨てる。
- 旧形式の `report-uri` は併記しない。
  Chromium は `report-to` があると `report-uri` を使わないためである。
- `webhook_event` は `required_header` で `Content-Type: application/reports+json` を必須にし、完全一致しない request を 401 で捨てる。
  CORS を設定しなくても、別オリジンのページは preflight のない `text/plain` の POST を送れるので、本文が正しくても受けない。
  Chromium は charset を付けずに送るので、完全一致で足りる。
- 報告は `logs/frontend_csp` で受ける。
  1 回の POST は複数の報告を持つ配列なので、`unroll` で報告ごとの record に分け、`logs/frontend` と同じ検証、filter、正規化の三段で処理する。
  型が `csp-violation` で、directive と disposition が形式に合う record だけを通す。
- 本文は `Browser CSP violation` に固定し、属性は `telemetry.signal`、`csp.directive`、`csp.disposition`、`csp.blocked` だけを残す。
  resource 属性は `logs/frontend` と同じ 4 つを Collector の値で付け、receiver が付ける scope の属性は消す。
- 文書の URL（`documentURL`、`url`、`referrer`）は残さない。
  画面に対応する URL は route template だけを残す方針で、Collector は生の path から route template を作れないためである。
- `blockedURL` は、`inline` などのキーワードはそのまま、階層を持つ URL は `scheme://host[:port]`、それ以外の URL は scheme だけに縮約する。
  CSP の許可は origin を単位に書くので、修正の判断に path は要らず、別オリジンの path にはこちらが管理しない値が入りうる。
  authority の全体が hostname（英数字、`.`、`-`）か角括弧の IPv6 と数値の port に一致しなければ、`csp.blocked` を残さない。
  数値でない port や `@` を重ねた userinfo は、URL の解析とずれた値を host として残すためである。
- `sourceFile`、`lineNumber`、`columnNumber` は捨てる。
  本番の報告から、違反したコードの位置は分からなくなる（画面は `documentURL` を残さないので元から分からない）。
  調べるときは、directive と止めた先を手がかりに、開発環境のブラウザで再現する。
  理由は Context に書いた。
- `originalPolicy`、`sample`、`referrer`、`user_agent` は捨てる。
  CSP に `'report-sample'` を足さない（足すと `sample` に DOM の文字列が入る）。
- Chromium は HTTP の `localhost` では `Reporting-Endpoints` を登録せず、報告を送らない。
  ローカルの `vp dev` と `vp preview` は HTTP なので、報告を見るには HTTPS で配信する必要がある。

### 段階

最初の段階（#150）で入れるのは Errors だけである。
2 つ目の段階（#151）で入れた Tracing（fetch と XHR）と `traces/frontend` は、#421 で外した。
SQL の span は、ブラウザと関係なく効くバックエンドの判断なので、[ADR-070](ADR-070-record-sql-spans-with-jooq-execute-listener.md) に分ける。
3 つ目の段階（#152）で、WebVitals、Session、View を入れる。
4 つ目の段階（#153）で、CSP 違反の報告と `logs/frontend_csp` を入れる。

### 本番の方針

- 本番の受け口は、アプリのサイドカーと分けた受信専用の Collector（gateway）に置く。
  ADR-043 のサイドカーは `localhost` で待ち受けるので、ブラウザから届かない。
  gateway は `/collect` と同じく `/csp-report` も受ける。
- 入口（CDN か ALB と WAF）で、サイズ、レート、Origin を制限する。
- CDN と reverse proxy は、`/collect` と `/csp-report` を転送するときに `Cookie`、`Authorization`、`Proxy-Authorization` を消す。
  Reporting API は同一オリジンの報告に Cookie を付けるので、`APP_SESSION` が認証に使わない Collector まで届くためである。
  開発では Vite の proxy が同じ header を消す。
- Loki は OTLP の log の属性を structured metadata に入れ、index label にするのは `service.name` などの一部の resource 属性だけである。
  `csp.blocked`、`session.id`、`measurement.value` は濃度が高いので、index label に昇格しない。
  `logs/frontend_csp` の resource 属性は Collector の環境変数の固定値なので、送り手は stream を増やせない。
  `logs/frontend` の `service.namespace` と `deployment.environment.name` は送り手の値を形式だけ検証して使うので、送り手が stream を増やしうる。
  これを Collector の値で上書きするかは、gateway のレートと Origin の制限と同時に決める。
- 本番の保存先は CloudWatch（ADR-043）とし、exporter の上書きで変えられる。
- ソースマップは hidden で生成し、配信物から除き、非公開の場所に release ごとに保存する。
  最初は必要なときに手で元に戻す。
  件数が増えたら Collector で戻す方式に移る。
- 本番で有効にする前の条件として、本番の受け口と、ADR-015 の受け入れ条件（保持期限による削除と緊急削除の検証）を満たす。
- 法務の確認（EU の ePrivacy 指令、日本の電気通信事業法の外部送信規律）は、転用先が[法務の確認の資料](../observability/browser-telemetry-legal-review.md)を使って受ける。

### 依存の信頼の例外

`frontend/pnpm-workspace.yaml` の `trustPolicyExclude` に `ua-parser-js@1.0.41` を、[ADR-022](ADR-022-exclude-semver-from-pnpm-trust-policy.md) の `semver@6.3.1` と並べて足す。
版を固定して例外にし、別の版へ例外が広がらないようにする。
`trustPolicy: no-downgrade`、`minimumReleaseAge`、`blockExoticSubdeps` は変えない。

`@grafana/faro-web-sdk` 2.12.1 は、`ua-parser-js` を 1.0.41 に exact で固定している。
`ua-parser-js` の 1.x の系列は npm provenance を一度も持たず、2.x の系列は 2.0.0-alpha.3（2023 年）から持つ。
pnpm は公開日で比べるので、2025-08-19 に公開した 1.0.41 を信頼の低下とみなし、`ERR_PNPM_TRUST_DOWNGRADE` で導入を止める。

registry の tarball には integrity と署名がある。
ただし、integrity が示すのは内容の一致だけで、誰が公開したかは示さない。
この依存が実行時の bundle に入るのは `FRONTEND_OTEL_ENABLED=true` でビルドしたときだけで、既定の無効のビルドには SDK のコードが入らない。

Faro が 1.0.41 を固定しなくなったら、この例外を外す。
Faro を更新するたびに、lockfile で `ua-parser-js` の版を確かめる。

## Consequences

### Positive

- ブラウザの例外を、バックエンドと同じ Grafana で `service.name=demo-web` として見られる。
- 出口が Collector の一つのままなので、本番の保存先は exporter の上書きで選び直せる。
- 例外、View、LCP、INP、CLS を匿名 session ID で相関でき、URL token と利用者情報を保存先へ残さない。
- 既定では SDK が入らず、CSP 違反の報告も送られないので、転用先は明示的に有効にするまで利用者のデータを集めない。
- SDK を差し替えるときの変更が `lib/telemetry.ts` の 1 ファイルに収まる（縮約の `lib/telemetry-sanitize.ts` は SDK に依存しない）。

### Negative

- faroreceiver は処理に失敗すると、payload の全体を Collector の標準出力に ERROR で出す。
  利用者のデータ（URL、user agent など）が Collector のログに残りうる。
  本番では、Collector のログの保持と閲覧をテレメトリと同じ扱いにする必要がある。
- faroreceiver は alpha で、Collector の更新で壊れうる。
  `task otel-collector-check` の Faro の fixture で検出する。
- 本文の解析は、faroreceiver が書く logfmt（go-logfmt）と OTTL の `ParseKeyValue` の差に依存する（`'` を解析の間だけ U+0001 に置き換えている）。
- URL token は終端まで多めに置換するため、URL の直後に空白なしで続く句読点も消える。
  秘密を残さないことを表示の再現性より優先する。
- batching を無効にするため、有効なビルドでは signal ごとに `/collect` の HTTP request が発生する。
- Faro の chunk は使わない計装も含むので、有効のときの chunk が大きい（約 112.5 kB、gzip で約 38.3 kB）。
- ブラウザから見た所要時間（通信、TLS、CDN、待ち時間を含む）と、画面の操作からバックエンドまでの 1 本の trace を失う。
- `ua-parser-js@1.0.41` を provenance のないまま受け入れる。
- `logs/frontend_csp` が使う `unroll` processor は logs で alpha で、Collector の更新で壊れうる。
  `task otel-collector-check` の CSP の fixture の件数の検査で検出する。
- 本番の CSP の報告から、違反した画面とコードの位置が分からない。
  画面は `documentURL` を残さないことで、コードの位置は #422 で分からなくなった。
  directive と止めた先を手がかりに、開発環境のブラウザで再現する。
- `/collect` は、広告ブロッカーの filter list に遮断されうる。
  遮断されると、ブラウザのテレメトリが届かない。
  遮断されるかは [手順](../observability/runbook-adblock-collect.md) で確かめる。
- `FRONTEND_OTEL_ENABLED=false` の環境では、CSP 違反の報告も届かないので、XSS の試みと CSP の設定の誤りに気づけない。
- HTTP のローカル開発では CSP の報告が届かない。
- 報告は Reporting API を実装した Chromium 系のブラウザからだけ届く。
  Firefox と Safari は `report-to` を無視するので、これらのブラウザの違反は届かない。
  報告がないことを、違反がないことと読むわけにはいかない。

### Neutral

- バックエンドの名前が `demo` から `demo-api` に変わるので、既存の Grafana の検索を直す必要がある。
- Collector の設定は、共通の `docker/otel-collector/config.yaml`（サイドカー）と、ブラウザの受け口の `docker/otel-collector/frontend.yaml`（gateway）の 2 ファイルに分ける。
  各ファイルは、receiver、processor、exporter、pipeline をそろえ、単独で起動できる。
  本番のサイドカーは `config.yaml` だけを読み、faro receiver と `webhook_event` receiver を起動しない。gateway は `frontend.yaml` だけを読む。
- ローカルは Collector を 1 つのコンテナにし、2 ファイルを重ねて読む。伏せ字と検証の処理は本番と同じファイルを読む。ずれるのは、2 か所の間のネットワーク、gateway の手前の流量の制限、`memory_limiter` の状態（ローカルは 1 つのプロセスが両方の pipeline で共有する）である。
- exporter（`otlp_http/lgtm`）と `memory_limiter` は、両方のファイルに同じ名前と同じ値で書く。2 つのファイルで同じリストを定義しない（重ねると、リストは後のファイルの値で置き換わる）。
- 本番の上書きファイルは、サイドカーと gateway のそれぞれに、exporter と各 pipeline の exporters を定める。定めなければ `otlp_http/lgtm` のままになる。
- `task otel-collector-check` が、重複した定義の一致、各ファイルの単独の `otelcol validate`、各ファイルだけで起動した Collector が開く受け口を確かめる。
- CSP の報告の `service.version` は、Compose が `version.txt` から渡す環境変数を Collector が付ける。
  この版は報告を送った bundle の版ではなく、Collector が起動したときに配信していた版を指す。
  Collector は報告から bundle の版を知れないので、配信の直後は古い bundle の違反が新しい版として記録されうる。
  `version.txt` の形式は版の検査が守り、検証の正規表現は形式に合わない値を消す。
- ルートの `.env` と `.env.test` を、新しい `.env.example` と `.env.test.example` から作り直す必要がある。

## Alternatives Considered

### 選択肢1: Grafana Alloy を追加する

- **Description**：Faro の受け口として Grafana Alloy を Collector と別に置く。
- **Pros**：Faro の公式の受け口で、設定例が多い。
- **Cons**：出口が二つになる。contrib の Collector に同じ upstream の receiver がある。

### 選択肢2: Spring Boot で受ける

- **Description**：`/collect` を Spring Boot の endpoint で受け、OTLP で Collector へ送る。
- **Pros**：受け口を増やさず、既存の API と同じ経路で受けられる。
- **Cons**：認証のない大量の入力を業務アプリで受けることになる。Collector の役割と重なる。

### 選択肢3: Sentry（または互換の GlitchTip）

- **Description**：ブラウザの例外を Sentry の SDK と保存先で扱う。
- **Pros**：エラーの画面が優れている。
- **Cons**：OTel と別の製品と保存先になり、出口が Collector の一つでなくなる（ADR-015）。

### 選択肢4: OpenTelemetry JS をブラウザで直接組み立てる

- **Description**：OpenTelemetry JS の SDK と計装をブラウザで組み合わせ、OTLP で送る。
- **Pros**：Faro の形式を介さず、OTel の形式のまま送れる。
- **Cons**：公式に experimental で、エラー、Web Vitals、セッション、送信を自前で組む範囲が広い。

### 選択肢5: CloudWatch RUM

- **Description**：本番の保存先の AWS が提供するブラウザの監視を使う。
- **Pros**：本番の保存先（ADR-043）と同じ AWS の中で完結する。
- **Cons**：ブラウザから AWS のエンドポイントへ直接送るので、`connect-src 'self'` を緩める必要があり、Collector の allowlist（ADR-015）も通らない。

### 選択肢6: `@grafana/faro-react`

- **Description**：Faro の React 向けパッケージのエラー境界とルーター計装を使う。
- **Pros**：React の component のエラーを Faro の部品で捕捉できる。
- **Cons**：ルーター計装が React Router 向けで、TanStack Router に使えない。エラーの捕捉は既存の route のエラー表示で足りる。

### 選択肢7: `getWebInstrumentations()` の既定

- **Description**：Faro の既定の計装の一覧をそのまま有効にする。
- **Pros**：設定が短い。
- **Cons**：Console、リソースの URL、クリックとキー入力まで集める。

### 選択肢8: ブラウザで head sampling する

- **Description**：Faro のセッションの samplingRate を 1 未満にして、ブラウザで送る量を減らす。
- **Pros**：ブラウザの送信量と保存先の量が減る。
- **Cons**：送信量の調整は、本番の入口（CDN か ALB と WAF）のレートの制限と合わせて決めるほうが一貫する。ブラウザだけで減らすと、入口の制限と二重になる。この判断は #185 で行う。

### 選択肢9: localStorage の persistent session

- **Description**：Faro のセッションを localStorage に保存し、タブとブラウザの再起動をまたいで続ける。
- **Pros**：複数のタブと日をまたぐ利用者の操作をつなげられる。
- **Cons**：日をまたいで同じ利用者を追える ID になり、プライバシーの判断が要る。

### 選択肢10: 本番のビルドで常に有効にする

- **Description**：ビルド時の切り替えを置かず、すべてのビルドに SDK を含めて送る。
- **Pros**：設定の漏れで収集が止まることがない。
- **Cons**：本番の受け口を誰かが足した時点で、法務の確認と ADR-015 の受け入れ条件を経ずに収集が始まる。転用先もそのまま引き継ぐ。

### 選択肢11: ソースマップを公開する

- **Description**：ソースマップを配信物に含め、ブラウザや保存先から読めるようにする。
- **Pros**：スタックトレースを元のコードの位置で読む手間がない。
- **Cons**：元のコード、コメント、内部の構造が見える。

### 選択肢12: 本文を `replace_pattern` で書き換える

- **Description**：faroreceiver が作る本文の logfmt から、`user_*`、`session_*`、`browser_*` などの組を正規表現で消し、本文を残す。
- **Pros**：本文の解析が要らず、例外の文脈を本文のまま読める。
- **Cons**：消す組を列挙する denylist になる。Faro の更新でメタデータの項目が増えると、そのまま保存先へ届く。

### 選択肢13: `OTEL_RESOURCE_ATTRIBUTES` で namespace を渡す

- **Description**：#149 の例のとおり、バックエンドの `service.namespace` を標準の環境変数 `OTEL_RESOURCE_ATTRIBUTES` で渡す。
- **Pros**：OpenTelemetry の標準の変数で、`application.yaml` を変えずに済む。
- **Cons**：フロントエンドの `vite.config.ts` が同じ値を読むには、組の並びを解析する必要があり、値を共有しにくい。`application.yaml` が各属性を個別の変数で必須にする方針とも合わない。

### 選択肢14: `ua-parser-js` を 2.x へ override する

- **Description**：pnpm の `overrides` で、Faro の依存の `ua-parser-js` を provenance のある 2.x に差し替え、trust policy の例外を置かない。
- **Pros**：`trustPolicyExclude` を増やさずに済む。
- **Cons**：2.x は AGPL-3.0-or-later で、1.x の MIT から license が変わる。Faro は 2.x で試されていない。

### 選択肢15: ブラウザの trace を送る（#151 で入れ、#421 で外した）

- **Description**：`@grafana/faro-web-tracing` で `/api/**` の fetch と XHR に `traceparent` を付け、ブラウザの span を `traces/frontend` で Collector へ送る。
- **Pros**：ブラウザから見た所要時間と、画面の操作からバックエンドまでの 1 本の trace を見られる。
- **Cons**：Context に書いた 3 つの理由（標準が実験的、バックエンドの sampling が効かない、残る情報が少ない）。

### 選択肢16: CSP 違反の報告を常に送る

- **Description**：`FRONTEND_OTEL_ENABLED` と関係なく、配信点が常に `report-to` と `Reporting-Endpoints` を付ける。
- **Pros**：Faro を使わない転用先も、XSS の試みと CSP の設定の誤りに気づける。
- **Cons**：転用先が有効にしていなくても、画面の URL、`referrer`、`user_agent` が受け口へ届く。

### 選択肢17: CSP 違反の報告に別の切り替えを置く

- **Description**：`FRONTEND_OTEL_ENABLED` と別の変数で、CSP 違反の報告だけを有効にする。
- **Pros**：Faro を使わずに、CSP 違反の報告だけを集められる。
- **Cons**：法務の確認と受け口の条件は両方で同じなので、変数が二つになっても判断は一つのままである。必要になった転用先が分ける。

## References

- [#149: ブラウザのテレメトリをバックエンドと同じ Grafana で見られるようにする](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/149)
- [#150: 1/4 ブラウザの例外を Grafana で見られるようにする](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/150)
- [faroreceiver v0.161.0 の receiver.go](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/v0.161.0/receiver/faroreceiver/receiver.go)
- [faro_to_logs.go v0.161.0](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/v0.161.0/pkg/translator/faro/faro_to_logs.go)
- [OTTL の ParseKeyValue](https://github.com/open-telemetry/opentelemetry-collector-contrib/blob/v0.161.0/pkg/ottl/ottlfuncs/README.md#parsekeyvalue)
- [#151: 2/4 画面の操作から DB までを一本のトレースで見られるようにする](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/151)
- [#421: ブラウザのトレースを外す](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/421)
- [#153: 4/4 CSP 違反の報告を Grafana で見られるようにする](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/153)
- [#422: CSP 違反の報告に残す属性を、止めた先までに減らす](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/422)
- [MDN: Content Security Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP)
- [W3C Reporting API](https://www.w3.org/TR/reporting-1/)
- [webhookeventreceiver v0.161.0](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/v0.161.0/receiver/webhookeventreceiver)
- [Loki の OTLP 取り込み](https://grafana.com/docs/loki/latest/send-data/otel/)
- [unrollprocessor v0.161.0](https://github.com/open-telemetry/opentelemetry-collector-contrib/tree/v0.161.0/processor/unrollprocessor)
- [Grafana Faro Web SDK 2.12.1](https://www.npmjs.com/package/@grafana/faro-web-sdk/v/2.12.1)
- [Grafana Faro Web Tracing 2.12.1](https://www.npmjs.com/package/@grafana/faro-web-tracing/v/2.12.1)
- [OpenTelemetry の instrumentation-fetch 0.222.0](https://www.npmjs.com/package/@opentelemetry/instrumentation-fetch/v/0.222.0)
- [OpenTelemetry JavaScript](https://opentelemetry.io/docs/languages/js/)
- [OpenTelemetry Browser](https://opentelemetry.io/docs/languages/js/getting-started/browser/)
- [ADR-014: SPA とバックエンドを同一オリジンで公開する](ADR-014-use-same-origin-spa-security-boundary.md)
- [ADR-015: 可観測性データを構造化し保護する](ADR-015-structure-and-protect-observability-data.md)
- [ADR-022: semver 6.3.1 を pnpm trust policy の例外にする](ADR-022-exclude-semver-from-pnpm-trust-policy.md)
- [ADR-032: Frontend を業務機能単位で構成する](ADR-032-organize-frontend-by-business-feature.md)
- [ADR-043: 本番の可観測性データを OpenTelemetry Collector で CloudWatch へ送る](ADR-043-send-production-telemetry-to-cloudwatch-via-otel-collector.md)
- [ADR-070: SQL の span を jOOQ の ExecuteListener で作り、SQL の文と値を入れない](ADR-070-record-sql-spans-with-jooq-execute-listener.md)

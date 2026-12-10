---
type: Convention
title: 可観測性データの規約
description: OpenTelemetry へ記録するデータ、例外の記録、ログとトレースの相関、テナントと利用者の項目、発生源で渡さない値、Collector の allowlist、本番のロググループ、保持、アクセス、本番の受け入れ条件を定め、可観測性データの実装、Collector の設定、本番収集基盤を変更するとき、フロントエンドのテレメトリに値を足すときに読む規約。
tags: [convention, observability, opentelemetry, security]
---

# 可観測性データの規約

バックエンドはログ、トレース、メトリクスを OpenTelemetry で Collector へ送ってコンソールにも ECS JSON を出し、フロントエンドは Faro Web SDK でブラウザの例外、画面遷移、Core Web Vitals を Collector へ送る。
ブラウザの trace は送らない（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。
CSP 違反は、ブラウザ自身が Reporting API で同一オリジンの `/csp-report` から Collector へ送る。
例外は logger へ渡して標準どおりに記録し、禁止値はアプリケーションから渡さない。
ログの属性は Collector の allowlist で絞り、保存先で閲覧の制限と表示時のマスクを行う。
設計判断は [ADR-015](../adr/ADR-015-structure-and-protect-observability-data.md)、[ADR-043](../adr/ADR-043-send-production-telemetry-to-cloudwatch-via-otel-collector.md)、[ADR-045](../adr/ADR-045-remove-aws-docs-and-production-cd-example.md)、[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)、[ADR-070](../adr/ADR-070-record-sql-spans-with-jooq-execute-listener.md)、[ADR-110](../adr/ADR-110-add-tenant-and-user-ids-to-logs-and-traces.md)、[ADR-140](../adr/ADR-140-drop-query-from-outbound-http-spans-at-source-and-collector.md) に記録している。

## 記録

コンソールログは一行一 JSON の Elastic Common Schema（ECS）で出力する。
OpenTelemetry appender は同じ Logback event を OTLP の LogRecord として送り、SLF4J の key-value をすべて属性にする。
MDC は、`tenant.id` と `user.id` だけを属性にする（`mdcAttributesIncluded`）。

アプリケーションログの message は検索可能な静的 event 名にし、変動する値は SLF4J の key-value 属性へ置く。
属性名には OpenTelemetry の semantic conventions が定義する名前を優先する。

## 例外の記録

例外は、例外オブジェクトを logger へ渡して記録する。

```java
log.atError().setCause(exception).log("Unhandled API exception");
```

OTLP では SDK が `exception.type`、`exception.message`、`exception.stacktrace` を付け、コンソールでは Spring Boot が `error.type`、`error.message`、`error.stack_trace` を出す。
`exception.*` の属性を key-value で手書きせず、例外の詳細を独自に整形しない。

予期しない 5xx 例外は `ERROR` で記録し、利用者には Problem Details の汎用の応答だけを返す。
予期した 4xx は Problem Details と HTTP status で処理し、同じ失敗を stack trace 付き `ERROR` として重複記録しない。
プロセス停止につながる構成不備などは、起動処理を担当する logger の severity と終了結果で区別する。

## ログとトレースの相関

アクティブな span 内のログには次の相関情報が付く。

- **コンソール**：Spring Boot が MDC から ECS JSON へ加える `traceId` と `spanId`
- **OTLP**：LogRecord の TraceId と SpanId

独自の request ID は追加しない。
Grafana では trace ID を使ってログとトレースを相互に検索する。
起動時やバッチの span 外で発生したログには相関情報がないため、空文字の ID を補わない。

## 作らない span

Spring Security の `security filterchain before` と `after` の span は作らない（`management.observations.enable` の `spring.security.filterchains: false`）。
この span は 1 回の要求ごとに 2 本でき、時間を持たず、フィルターの数だけ event が増える。
認可の span（`authorize request`）は残す。

## テナントと利用者

認証した要求とリスナーの中のログと、HTTP の受信の span に、テナントと利用者の ID を付ける（[ADR-110](../adr/ADR-110-add-tenant-and-user-ids-to-logs-and-traces.md)）。

- **`tenant.id`**：テナントの `public_id`（`TenantId.toString()` の UUID）。業務テーブルの `tenant_public_id` でそのまま引ける。`tenancy.m_tenant` の主キーの `tenant_id`（bigint）ではない。
- **`user.id`**：アプリの利用者の ID（`AppUserPrincipal.userId()`、`tenancy.m_user` の `public_id` の UUID）。IdP の `sub` ではない。

ログでは、2 つを MDC に入れ、ログを書く処理から key-value で渡さない。

- `tenant.id` は、`TenantContext.call` がテナントを束縛する間だけ入る。リクエストのログにもリスナーのログにも付く。
- `user.id` は、`UserIdMdcFilter` が、アプリの利用者（`AppUserPrincipal`）として認証したリクエストの間だけ入れる。リスナーのログには付かない。
- `TenantSelectionFilter` が所属を引き直す間のログは、`user.id` を持ち、束縛の前なので `tenant.id` を持たない。
- コンソールの ECS JSON では `{"tenant":{"id":…},"user":{"id":…}}` の入れ子の項目になり、OTLP では LogRecord の属性になる。
- リスナーの外で記録するログ（リスナーが投げた例外を Spring の `SimpleAsyncUncaughtExceptionHandler` が記録する ERROR など）は、`tenant.id` を持たない。

`TenantSecurityCustomizer` は、`UserIdMdcFilter` を `SecurityContextHolderFilter` の直後（`CsrfFilter` の前）に、`TenantSelectionFilter` を `ExceptionTranslationFilter` と `AuthorizationFilter` の間に置く。
次のログは、束縛の外で記録するので `tenant.id` を持たず、認証したアプリの利用者のものなら `user.id` を持つ。

- `AuthorizationFilter` が拒否し、`ExceptionTranslationFilter` が返す 403
- `TenantSelectionFilter` が投げる `TenantNotSelectedException`
- `CrossOriginRequestFilter` が拒否する、別のオリジンからの更新系の要求
- CSRF の検証の失敗

認証していないリクエストのログは、`user.id` も `tenant.id` も持たない。
401 と Spring Security の entry point のログがこれにあたる。

Controller の中の `@PreAuthorize` が拒否したときのログは、2 つを持つ。

トレースでは、`TenantSelectionFilter` が HTTP の受信の span にだけ、2 つを属性として付ける。
`TenantSelectionFilter` の手前で拒否する CSRF の失敗と別のオリジンからの更新の拒否の span は、ログと違い、どちらも持たない。

- Micrometer の Observation の高い濃度の key value にだけ入れ、低い濃度の key value に入れない（理由は ADR-110）。
- リスナーの処理の span は Spring Modulith が作る。この span には付けない。リスナーのログには `tenant.id` が付くので、ログの trace ID からたどる。
- Micrometer Tracing の baggage（`management.tracing.baggage.*`）で伝えない。

## 発生源で渡さない値

次の値は、アプリケーションのコードから message、属性、URL、span のいずれにも渡さない。

- Authorization、Cookie、認証 session ID、IdP の `sub`、token、password、secret、接続文字列
- request body、response body、フォーム入力、DOM text
- query string、URL fragment
- SQL、認可判断で存在確認に使える値
- 氏名、メールアドレス、login ID、住所、電話番号

利用者とテナントを指す ID は、アプリが採番した `user.id`（利用者の ID）と `tenant.id`（テナントの `public_id`）だけを渡す（「[テナントと利用者](#テナントと利用者)」）。

ログの属性で許可するのは、例外の属性（`exception.type`、`exception.message`、`exception.stacktrace`）、HTTP status、409 の種類（`conflict.kind`）、401、403、404、409、422 の problem type（`problem.type`）、OIDC のログインの失敗の error code（`error.type`）、テナントと利用者の ID（`tenant.id`、`user.id`）、trace と span の相関情報、業務上必要な内部 ID である。
イベント出版の定期の再投入と手での 1 回の再投入は、業務上必要な内部 ID として出版の ID、イベントの型とリスナーの完全修飾名、試行の回数（`event_publication.id`、`event_publication.event_type`、`event_publication.listener_id`、`event_publication.completion_attempts`）と、1 回の実行の件数と、回数の上限を超えて `FAILED` に残った出版の件数（`event_publication.resubmitted.count`、`event_publication.over_limit.count`）と、手での 1 回の再投入の結果の件数（`event_publication.completed.count`、`event_publication.incomplete.count`、`event_publication.remaining.count`）を出す（[ADR-079](../adr/ADR-079-resubmit-failed-event-publications-periodically-with-shedlock.md)）。
ログインの失敗の `error.type` に入る値は「[ログインの失敗](../web-api/authentication-and-session.md#ログインの失敗)」に書く。
IdP が書く `error_description` はログへ渡さない。
イベントの本文（`serialized_event`）は読まず、ログへ渡さない。
内部 ID と氏名などの表示値を同じ event へ載せない。
MDC が付ける `user.id` と `tenant.id` はこの規則の対象外とするが、要求とリスナーの中の event に付くので、ログを書く処理は利用者とテナントの表示値（利用者の氏名、テナントの名前）を event へ載せない。
HTTP の URL パスは span に入るため、API のパスに個人データと秘密情報を置かない。
送信の HTTP の span の `http.url` と、`http.client.requests` の tag の `uri` からは、`QueryFreeClientRequestObservationConvention` がクエリ、fragment、userinfo（`user:password@`）を落とす。
Boot の `RestClient.Builder` を通らない client の span の URL の属性からは、Collector がクエリと fragment を落とす。userinfo は落とさない（[ADR-140](../adr/ADR-140-drop-query-from-outbound-http-spans-at-source-and-collector.md)）。
ブラウザの例外は画面の route template を `view.name` に持つため、画面の path にも個人データと秘密情報を置かず、識別子は内部 ID にする（[フロントエンドのURL設計](../frontend/url-design.md)）。
DTO やエンティティを logger へ渡さず、許可した値だけを個別の属性として渡す。

SQL の span（jOOQ の `jooq.query`）は、SQL の種類だけを名前に持ち、SQL の文、バインドの値、例外のメッセージを持たない（[ADR-070](../adr/ADR-070-record-sql-spans-with-jooq-execute-listener.md)）。

ブラウザでは、TanStack Router が解決した route template だけを画面の `view.name` に使う。
例外のメッセージと stacktrace に含まれる絶対 URL と `/` で始まる相対 URL は、scheme、path、query、fragment を含む token 全体を `[redacted-url]` に置き換える。
ただし、同一オリジンのビルドのファイル名（`/assets/<名前>.js`）に行と列が続く stack frame は、origin を落とした path と行と列だけを残す。
hash 付きのファイル名は秘密を含まず、source map で元の位置に戻すのに要るためである。
query か fragment を持つ URL、別オリジンの URL、`/assets/` 以外の path は、ファイル名が `.js` で終わっても token 全体を置き換える。
Session、View、Errors、WebVitals だけを明示的に有効にし、Console、Performance、UserAction、Frustration、Navigation、CSP は有効にしない。
Web Vitals は LCP、INP、CLS の主値を一つだけ残し、付加情報を送らない。
匿名の Faro session ID は同じタブの signal の相関だけに使い、`sessionStorage` に保持する。
ログアウトの送信前に session ID を切り替え、`__Host-APP_SESSION` と利用者情報へ結び付けない。
ブラウザは `traceparent` を付けず、span も送らない。
Collector へは Cookie を送らない（`credentials: "omit"`）。
`/collect` のパスと配信する host は、広告ブロッカーの filter list に遮断されないことを[手順](runbook-adblock-collect.md)で確かめてから変える。
CSP 違反の報告は Reporting API が同一オリジンの Cookie を付けて送るので、`/collect` と `/csp-report` を転送する層（開発は Vite の proxy、本番は CDN か reverse proxy）が `Cookie`、`Authorization`、`Proxy-Authorization` を消す（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。

CSP 違反の報告は、ブラウザが文書の URL、`referrer`、`user_agent`、適用中の CSP の全体を本文に入れて送る。
Collector は文書の URL と `sourceFile` を残さず、`blockedURL` を origin か scheme かキーワードまで縮約する（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。
CSP に `'report-sample'` を足さない。
足すと、報告の `sample` に違反した DOM の文字列が入る。

ブラウザの例外、画面の計測、CSP 違反の報告を送るかは `FRONTEND_OTEL_ENABLED` で決め、既定は無効にする。
有効のときだけ、ビルドが SDK を bundle に入れ、配信点が CSP の `report-to` と `Reporting-Endpoints` を付ける。
SDK はビルドの値に、header は配信点の環境の値に従うので、二つを同じ値にする（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。
環境ごとの値は次のとおり。

- 開発（`.env`）：既定は `false`。
  ローカルで例外を送って確かめるときだけ `true` にし、`task compose-up` と `task fe-dev` の再起動で有効にする（[ローカルでトレースを見る](runbook-local-traces.md)）。
- E2E（`.env.test`）：`true`。`task e2e` が Faro を有効にしてビルドし、`/collect` は `page.route` で止める。
- DAST（`.env.test`）：`true`。bundle は無効のままビルドし、`--mode test` の preview が `report-to` を付ける。ZAP の除外は、この CSP と完全一致で比べる。
- CI の本番ビルド検査（`task fe-test-build`）：`false` を強制し、無効のビルドに SDK と OpenTelemetry JS が入らないことを grep で確かめる。
- 本番と STG：faro receiver を公開する gateway を作るまで無効にする（親 Issue #149）。gateway が整うまで有効にしても受け口がないため届かない。

例外メッセージに個人データが混ざることは、例外を記録する以上避けられない。
これは発生源で禁じず、保存先の閲覧の制限と表示時のマスクで扱う。
例外メッセージに秘密情報が入る例外をアプリケーションで投げない。

渡さないと決めた値の混入を検知した場合は、[可観測性データ混入対応](runbook-data-contamination.md)に従う。

## Collector の allowlist

OTLP のデータはすべて Collector を通す。
Collector の設定は、バックエンドの OTLP を受ける共通の `docker/otel-collector/config.yaml` と、ブラウザの受け口の `docker/otel-collector/frontend.yaml` に分け、ローカルと本番で共有する。
各ファイルは単独で起動できる。ローカルは 2 ファイルを重ねて読み、本番のサイドカーは `config.yaml`、gateway は `frontend.yaml` だけを読む。
exporter と `memory_limiter` は、両方のファイルに同じ名前と同じ値で書く。

- **ログ**：transform processor の `keep_keys` で、許可した属性だけを残す。
- **バックエンドのトレース**：`transform/trace_attributes` で、span の属性 `http.url`、`url.full`、`http.target`、`uri` の `?` と `#` 以降を落とし、`url.query` を消す。span の属性に allowlist はかけない。event と status の説明は加工しない。
- **バックエンドのメトリクス**：加工しない。計装を追加して禁止値が入る属性が見つかった場合は、transform で消す。

ログに属性を追加するときは、Collector の `keep_keys` とこの文書の許可する値を同じ変更で直す。
フロントエンドのテレメトリの値、送信先、端末に保存する識別子を変えるときは、[法務の確認の資料](browser-telemetry-legal-review.md)も同じ変更で直す。
現在の `keep_keys` は、使っている `exception.type`、`exception.message`、`exception.stacktrace`、`http.response.status_code`、`conflict.kind`、`problem.type`、`error.type`、`tenant.id`、`user.id`、`event_publication.id`、`event_publication.event_type`、`event_publication.listener_id`、`event_publication.completion_attempts`、`event_publication.resubmitted.count`、`event_publication.over_limit.count`、`event_publication.completed.count`、`event_publication.incomplete.count`、`event_publication.remaining.count` だけを持つ。

フロントエンドのログは、バックエンドと別の pipeline（`logs/frontend`）で絞る。
検証、filter、正規化の三段で faro receiver の logfmt 本文を処理し、検証済みの record だけを保存先へ送る。

許可する record は次のとおりである。

- 例外は本文を `Browser exception` に固定し、`telemetry.signal`、`exception.type`、`exception.message`、任意の `exception.stacktrace`、`session.id`、検証済み View がある場合の `view.name` だけを残す。
- 画面遷移は本文を `Browser view` に固定し、`telemetry.signal`、`view.name`、`session.id` だけを残す。
- Web Vitals は本文を `Browser web vital` に固定し、`telemetry.signal`、`measurement.type`、`measurement.name`、`measurement.value`、`view.name`、`session.id` だけを残す。

route template の allowlist は `/`、`/logged-out`、`/login-failed`、`/members`、`/session-expired`、`/tenants` で、`transform/frontend_validate` の 1 か所だけに書く。
route params の `$` は、Collector の環境変数の展開と正規表現の終端を避けるため、allowlist に `[$$]` と書く。
`task fe-route-tree-check` と `task otel-collector-check` は、この allowlist が `routeTree.gen.ts` の `fullPaths` と一致しなければ失敗する。
route を追加するときは、Collector の allowlist とこの文書を同じ変更で更新する。
allowlist は環境変数にしない。
Collector は環境変数の既定値に `$` を書けず、本番で上書きして広げられる値にもしないためである。
session ID は `^[a-km-zA-HJ-NP-Z0-9]{10}$` に一致する匿名の Faro ID だけを許可し、UUID の `__Host-APP_SESSION` を拒否する。
この形式も `transform/frontend_validate` の 1 か所だけに書く。
resource 属性は `service.name`、`service.namespace`、`service.version`、`deployment.environment.name` だけを残し、`service.name` は Collector の `FRONTEND_OTEL_SERVICE_NAME` で上書きする。

CSP 違反の報告は、`webhook_event` receiver から別の pipeline（`logs/frontend_csp`）で絞る。
`unroll` で報告ごとの record に分け、型が `csp-violation` で directive と disposition が形式に合う record だけを通す。
本文は `Browser CSP violation` に固定し、残す属性は次の 4 つである。

- `telemetry.signal`：`csp-violation` に固定する。
- `csp.directive`、`csp.disposition`：検証済みの `effectiveDirective` と `disposition`。
- `csp.blocked`：`blockedURL` のキーワード（`inline` など）、階層を持つ URL の `scheme://host[:port]`、それ以外の URL の scheme のいずれかを小文字で残す。300 文字を超える値は残さない。
  authority の全体が hostname（英数字、`.`、`-`）か角括弧の IPv6 と数値の port に一致しない階層 URL（数値でない port、`@` を重ねた userinfo など）は残さない。

違反した自分のファイルと行と列（`sourceFile`、`lineNumber`、`columnNumber`）と、`documentURL`、`referrer`、`originalPolicy`、`sample` は残さない。
本番の報告から違反した画面とコードの位置は分からないので、directive と止めた先を手がかりに開発環境で再現する（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。

resource 属性はフロントエンドのログと同じ 4 つを Collector の値で付け、receiver が付ける scope の属性は消す。
`service.version` は Compose が `version.txt` から渡す `FRONTEND_SERVICE_VERSION` である。
この版は報告を送った bundle の版ではなく、Collector の起動時に配信していた版を指す。

自由入力を正規表現でマスクする処理は Collector に置かない。
表記ゆれによる取りこぼしと誤マスクが起きるため、検知は保存先のデータ保護ポリシーで行う。
URL の query と fragment の除去はこの規則の対象外とし、フロントエンドの pipeline に限って置く（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。

faro receiver は処理に失敗すると、payload の全体を Collector 自身のログに ERROR で出す（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。

全 pipeline の最初の processor に `memory_limiter` を置く（`check_interval: 1s`、`limit_percentage: 80`、`spike_limit_percentage: 25`）。
上限を超えると受信を拒否し、Collector が OOM で落ちる前に負荷を落とす。
OTLP は 503 を返すので送り手が再送する。
faro と `webhook_event` は再送されず、拒否したデータは失われる。
faro は拒否のときも payload の全体を ERROR で出す（上の ADR-068 の記録と同じ）。
`limit_percentage` は cgroup の上限があればそれを、なければホストのメモリを基準にする。
Compose の `otel-collector` にはメモリ上限が無いので、ローカルでは実質働かない。
本番のサイドカーは、コンテナ単位のメモリ上限を置いて初めて意味を持つ。
上限を決めたときに `GOMEMLIMIT` を hard limit の 80% で足す。それまでは設定しない。

transform と filter の `error_mode` は `ignore` にする。
失敗した文は Collector のログに warn で出て、処理は続く。
通常の経路で失敗する文には、guard を付けて実行しない。
OTTL の関数には、nil や一致しない入力で失敗するものがある（`Len`、`ExtractPatterns` など）。
失敗する文が通常の経路に残ると、`error_mode: ignore` の warn が record ごとに出て、文を壊した退行の warn と区別できない。

`transform/frontend_csp_parse` だけは `silent` に残し、理由を設定のコメントに書く。
JSON でない本文を送られるたびに、送り手が書いた文字を含む warn が出るためである。

## 検証

- **`task otel-collector-check`**：許可していない属性を含む OTLP のログを Collector に流し、出口に残らないことと、許可した属性が残ることを確かめる。
  `config.yaml` と `frontend.yaml` の `memory_limiter` と exporter が同じ定義であること、各ファイルが単独で `otelcol validate` を通ることも確かめる。
  `config.yaml` だけで起動した Collector はブラウザの受け口を開かず、`frontend.yaml` だけで起動した Collector は OTLP の受け口を開かないことも確かめる。
  Faro の fixture もフロントエンドの pipeline に流し、同じ session ID の例外、View、LCP、INP、CLS だけが残ることを確かめる。
  URL token、UUID の session ID、利用者情報、DOM 情報、追加の measurement 値が出口に残らないことも確かめる。
  同一オリジンの `/assets/<名前>.js` の stack frame が path と行と列だけで残り、query か fragment を持つ URL と別の path が置き換わることも確かめる。
  最初に、route の allowlist と `routeTree.gen.ts` の一致も確かめる。
  同じ fixture は trace も持ち、faro receiver がそれを受け付けることと、出口のどのファイルにも trace ID が現れないことを確かめる。
  faro receiver を使う trace の pipeline がないので、span は捨てられる。
  faro receiver の受け口が、GET に 405、`text/plain` に 415、別のパスに 202、1 MiB を超える本文に 400 を返すことも確かめる。
  CSP の報告の fixture（`csp-reports.json`）を `logs/frontend_csp` に流し、出口の件数、4 つの属性、縮約した URL、resource 属性、空の scope の属性を確かめる。
  fixture は、query と fragment、大文字の scheme、userinfo、path の ID、長すぎる origin、数値でない port、`@` を重ねた userinfo、`documentURL`、`sourceFile`、`lineNumber`、`columnNumber` の入力、`disposition` のない報告、CSP 以外の型（deprecation、intervention、crash）を含み、CSP 以外の型、不正な directive、`disposition` のない報告が捨てられることを確かめる。
  `webhook_event` の受け口が、`application/reports+json` 以外の `Content-Type`（旧形式、header なし、有効な本文の `text/plain`）に 401、正しい `Content-Type` の JSON でない本文に 200（出口には残さない）、64 KiB を超える本文と空の本文に 400、GET に 405、別のパスに 404 を返すことも確かめる。
  `blockedURL` が無い報告と空の報告も流し、`csp.blocked` を残さず報告だけが残ることを確かめる。
  Collector の設定を変えたら実行する。
  span の fixture（`traces.json`）を `traces` pipeline に流し、URL の属性からクエリと fragment が落ち、`url.query` が消え、パスとほかの属性が残ることを確かめる。
- **`task otel-collector-check` のログの検査**：fixture を流し終えた後、Collector のログに `failed to execute statement` が 1 件もないことを確かめる。
  `error_mode: ignore` の processor で通常の経路の文が失敗すると、ここで落ちる。
  `value` が無い exception と空の exception、`blockedURL` が無い報告と空の報告は、guard の欠落を捕まえる fixture である。
- **`ObservabilityContractTest`**：key-value と例外が LogRecord の属性になることと、ログとトレースの resource が同じ `service.instance.id` を持つことを確かめる。
  MDC の `tenant.id` と `user.id` がコンソールの JSON の入れ子の項目と LogRecord の属性に出ることと、テナントを選んだ要求の中のログと受信の span がその 2 つを持つことも確かめる。同じ要求の trace が `security filterchain` の span を持たず、認可の span を持つことも確かめる（`http.server.request.duration` の tag が持たないことは[指標の名前と属性](metrics.md#検証)で確かめる）。
- **`ClientSpanContractTest`**：Boot の `RestClient.Builder` から作った client で、クエリ、fragment、userinfo、`Authorization`、`Cookie`、request body に秘密を入れて呼び、4xx の例外を含む終えた span のどこにも秘密がないこと、`http.url` と `uri` がクエリなしで残ること、`http.client.requests` の `uri` の tag がクエリを持たないことを確かめる。`QueryFreeClientRequestObservationConvention` を外すと落ちる。
- **`LedgerOpenedListenerTest`**：テストの harness のリスナーの中のログが、イベントのテナントの `tenant.id` を持ち、発行したスレッドの MDC の `user.id` を持たないことを確かめる。
- **`TenantContextTest`**：MDC の `tenant.id` が、入れ子の束縛から戻ると外側のテナントに戻り、束縛を出ると消えることを確かめる。

## 本番の保存先

本番の可観測性データは CloudWatch だけに保存する（[ADR-043](../adr/ADR-043-send-production-telemetry-to-cloudwatch-via-otel-collector.md)）。

- アプリケーションは OTLP を Fargate タスクのサイドカーの OpenTelemetry Collector（contrib）へ送る。Collector はログを CloudWatch Logs、トレースを X-Ray、メトリクスを CloudWatch へ送る。
- 本番のサイドカーの Collector は `docker/otel-collector/config.yaml` に、gateway は `docker/otel-collector/frontend.yaml` に、exporter と拡張と各 pipeline の exporters だけを定める上書きファイルを重ねる。processors は上書きしない。
  gateway を作った後、サイドカーは `frontend.yaml` を読まないので、faro receiver と `webhook_event` receiver を起動しない（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。
- アプリケーションのロググループ、標準出力のロググループ、`aws/spans` ロググループに CloudWatch Logs のデータ保護ポリシーを設定し、個人データと秘密情報を検知して表示時にマスクする。日本の氏名と電話番号は custom data identifier で補う。
- 標準出力は WARN 以上だけを別のロググループへ送り、起動時と Collector の障害時の調査に使う。

## 本番のロググループ

本番のアプリケーションのログは、サービスごとに二つのロググループへ保存する。
ロググループを他のサービスと共有しない理由は [ADR-045](../adr/ADR-045-remove-aws-docs-and-production-cd-example.md) に記録している。

- 一つのサービスに、Collector から OTLP で送るアプリケーションのロググループと、WARN 以上の標準出力のロググループを一つずつ作る。他のサービスと共有しない。
- この二つ以外に、一つのサービスのログを複数のロググループへ分けない。セキュリティ監査ログと通常のログのように保持期間が異なる場合に限り、分けてよい。
- 複数のサービスを横断して調べるときは、CloudWatch Logs Insights で複数のロググループを指定して検索する。
- 二つのロググループの保持期間は、次節の通常のアプリケーションログの保持期間に設定し、無期限のまま残さない。
- 標準出力のロググループのログストリームはタスクごとに分ける。`awslogs` ドライバーに `awslogs-stream-prefix` を設定すると、ストリーム名にタスク ID が入る。CloudWatch Logs の緊急削除はログストリームかロググループの単位になる（[ADR-043](../adr/ADR-043-send-production-telemetry-to-cloudwatch-via-otel-collector.md)）。
- アプリケーションのロググループのログストリームの単位は未定である。ストリーム名は Collector が送る `x-aws-log-stream` ヘッダーで決まり、本番の上書きファイルはまだない。上書きファイルを作るときに、タスクごとの値を渡す方法を決める。

## トレースの標本化

本番でトレースを標本化するときは、アプリケーションの標本化率（`MANAGEMENT_TRACING_SAMPLING_PROBABILITY`）を 1.0 のままにし、Collector の tail sampling で、エラーの trace と遅い trace をすべて残す。
アプリケーションの標本化率を下げて、エラーの trace を落とさない。
tail sampling の processor は、本番の Collector の上書きファイルを作るときに足す。足すまでは、標本化率を 1.0 から下げない。
理由は [ADR-134](../adr/ADR-134-read-http-requests-from-traces-and-metrics-without-access-log.md) に記録する。

## 保持とアクセス

通常のアプリケーションログは本番保存先で 30 日後に自動削除する。
閲覧権限は運用担当者と障害対応者に限定し、閲覧操作を監査する。
マスクを外して読む権限（`logs:Unmask`）は障害対応者に限る。
セキュリティ監査ログが必要になった場合は、通常ログと別のデータセット、権限、保持期間を定める。
ローカル LGTM は開発用の一時データに限定し、本番データを投入しない。

## 本番の受け入れ条件

本番の収集基盤は、次の条件を実環境で確認できるまでリリースしない。

1. 30 日の retention が保存先で強制される。
2. 対象期間または対象 stream を緊急削除できる。
3. 閲覧権限と監査ログが有効である。
4. trace ID からログを、ログから trace を検索できる。
5. 許可していない属性を持つ検査用 event が、保存前に属性を除かれる。
6. メールアドレスを含む例外メッセージが、表示時にマスクされる。
7. `exception.type`、`exception.message`、`exception.stacktrace` が OTLP 属性として検索できる。
8. ブラウザの例外が `logs/frontend` から本番の保存先へ届き、ローカル向けの `otlp_http/lgtm` へ送られない。

## 出典

- フューチャー株式会社「AWS設計ガイドライン」（[アーキテクチャ設計ガイドライン](https://future-architect.github.io/arch-guidelines/documents/forAWS/aws_guidelines.html)、commit `e309a6d`）、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)
- 「本番のロググループ」の節は、この原文をこのリポジトリの規約に合わせて抜粋、再構成、改変している。取り込みの方針は [ADR-040](../adr/ADR-040-import-future-architecture-guidelines.md) に従う。

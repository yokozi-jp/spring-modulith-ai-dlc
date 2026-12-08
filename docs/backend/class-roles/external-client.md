---
type: Convention
title: クラスの役割：外部システムの Client
description: infrastructure.client に置き、外部システムのインタフェースを HTTP で実装する Client の定義、置き場所と命名、必須の記述（タイムアウトと名前付きの Resilience4j の instance）、呼び出しの結果の分類、依存、例、テスト（LoopbackHttpServer と WireMock）、アンチパターン、作成時のチェックリストを定める。外部システムの HTTP API を呼ぶ実装を作るときに読む。
tags: [convention, backend, class-role]
---

# クラスの役割：外部システムの Client

`<ExternalSystem>Client` は、`domain.model` の外部システムのインタフェースを HTTP で実装するクラスであり、`infrastructure.client` に package-private で置いて `@Component` を付ける。
接続先の URL は設定から受け取り、タイムアウトを設定し、Boot の自動構成の `RestClient.Builder` から作った `RestClient` で呼ぶ。
名前付きの Resilience4j の instance を、この層のメソッドにだけ付ける。
呼び出しの結果は四つに分け、再投入で回復できる失敗だけを例外で投げる。
本番のコードに外部システムの偽物を置かず、ローカルとテストでは WireMock が外部システムを偽る。
役割の決定理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に、偽物と結果の分類の決定理由は [ADR-072](../../adr/ADR-072-fake-external-systems-with-wiremock.md) に示す。

## 定義

Listener から呼ばれる CommandHandler は、メールの送信のような外部システムを[外部システムのインタフェース](external-system-interface.md)で呼び、HTTP の詳細を知らない。
**外部システムの Client**（`<ExternalSystem>Client`）は、そのインタフェースを、外部システムの HTTP API の呼び出しで実装するクラスである。
URL、JSON の形、タイムアウト、サーキットブレーカー、リトライは、Client だけが扱う。

Client は業務規則を持たない。
外部システムの応答を Domain の型に変換して返すだけにする。
本番のコードには実際の HTTP の Client だけを置き、偽物の分岐や mode の設定を持たない。

Client はユースケースの進行役でもない。
いつ呼ぶかは、インタフェースを通して呼ぶ [CommandHandler](command-handler.md) が決める。

## 置き場所と命名

- `com.example.demo.<feature>.infrastructure.client` に置く。
- 名前は外部システムのインタフェースの名前に `Client` を付ける（`MailSender` の実装は `MailSenderClient`、テストの harness の `HarnessGateway` の実装は `HarnessGatewayClient`）。
- Resilience4j の instance の名前と設定のキーは、外部システムの名前の kebab-case にする（`harness-gateway`、`harness-gateway.base-url`）。
- 外部 API の JSON の形は、Client にネストした private の record にする（`<Operation>Body`、`<Operation>Reply`）。
  名前を `Request` や `Response` で終えない。

## 必須の記述

- `@Component` を付けた package-private の `class` にし、`final` を付けず、外部システムのインタフェースを実装する。
- コンストラクタは一つにし、Boot の自動構成の `RestClient.Builder`、`ClientHttpRequestFactoryBuilder<?>`、`HttpClientSettings` と、`@Value("${<external-system>.base-url}") final String baseUrl` と、`@Value` の `Duration` の `connect-timeout` と `read-timeout` を受け取る。
  `application.yaml` の `base-url` は既定値のない環境変数（`${<EXTERNAL_SYSTEM>_BASE_URL}`）にし、未設定なら起動に失敗させる。
  WireMock の URL は env の例と compose ファイルにだけ書く。
- コンストラクタで、注入された `ClientHttpRequestFactoryBuilder` に、`HttpClientSettings` へ接続のタイムアウト（1 秒）と呼び出しのタイムアウト（2 秒）を足した値（`settings.withTimeouts(...)`）を渡して request factory を作る。
  それを `RestClient.Builder` の `baseUrl` と `requestFactory` に渡し、`build()` で `RestClient` を作る。
  request factory の種類とリダイレクトなどの共通設定は `application.yaml` の `spring.http.clients` が持つ。
  今は JDK の `HttpClient` に固定し、リダイレクトは辿らない（更新の POST を設定にない URL へ送り直さない）。
  `RestClient.builder()`、`RestClient.create()`、`ClientHttpRequestFactoryBuilder.jdk()` などは、Boot の計測と `spring.http.clients.*` を通らないため使わない。
  値は `application.yaml` の `<external-system>` に固定値で書き、テストが同じ値を読めるようにする。
- トランザクションの中で呼ぶ Client は、最悪の時間を `idle_in_transaction_session_timeout` より短くする。
  [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) により、Listener は CommandHandler のトランザクションの中で外部システムを呼ぶ。
  最悪の時間は、(接続のタイムアウト + 呼び出しのタイムアウト) × retry の試行の回数 + 再試行の待ちの合計である。
  これが `DB_IDLE_IN_TRANSACTION_TIMEOUT_MS`（[ADR-055](../../adr/ADR-055-set-db-time-limits-per-connection.md)）以上だと、待つ間に PostgreSQL が接続を切り、結果を記録できない。
  接続 1 秒、呼び出し 2 秒、試行 1 回なら 1 × (1 秒 + 2 秒) + 0 = 3 秒で、ローカルとテストの 10 秒より短い。
  `DemoApplicationTest` が束縛した設定からこれを確かめる。
- 実装するメソッドに `@CircuitBreaker(name = "<external-system>")` と `@Retry(name = "<external-system>")` を付ける。
  リトライはこの層だけで行い、CommandHandler や HTTP クライアントで重ねない。
- instance の設定は、`application.yaml` の `resilience4j` に、既定の設定を継承して書く。
  冪等性キーを渡さない更新の操作は `retry` の `default` を、GET などの冪等な操作は `idempotent` を継承する。
  冪等性キーで重複を防げる操作も、Listener が呼ぶ CommandHandler のトランザクションの中で呼ぶなら、`default` を継承して試行を一回にし、失敗した呼び出しはイベント出版の再投入でやり直す（`harness-gateway`）。
- 冪等性キーを受け取る操作は、キーを外部システムの API が定めるヘッダー（`HarnessGatewayClient` の例では `Idempotency-Key`）で送る。
- 外部システムの応答は、Domain の型（`MailOutcome`、`MailMessageId`）に変換して返す。
- 応答は `toEntity` で状態のコードと本文を受け取り、契約に合うことを確かめてから変換する。
  たとえば、状態のコードが契約の値で、本文に空でない識別子と既知の状態の値があることを確かめる。
  合わない応答は例外にせず、契約の不備の結果にする。
- 呼び出しの結果は、次の節の四つに分けて扱う。
- クラス、定数、フィールド、コンストラクタ、実装するメソッドに Javadoc を書く。
- `infrastructure.client` のパッケージに `@NullMarked` を宣言する `package-info.java` を置く。

タイムアウト、リトライ、サーキットブレーカーの値は [ADR-019](../../adr/ADR-019-define-resilience-and-capacity-guardrails.md) に従う。

```yaml
<external-system>:
  base-url: ${<EXTERNAL_SYSTEM>_BASE_URL}
  connect-timeout: 1s
  read-timeout: 2s

resilience4j:
  circuitbreaker:
    instances:
      <external-system>:
        base-config: default
        ignore-exception-predicate: com.example.demo.<feature>.infrastructure.client.IgnoredClientErrorPredicate
  retry:
    configs:
      idempotent:
        retry-exceptions:
          - org.springframework.web.client.ResourceAccessException
          - org.springframework.web.client.HttpClientErrorException$TooManyRequests
          - org.springframework.web.client.HttpServerErrorException$BadGateway
          - org.springframework.web.client.HttpServerErrorException$ServiceUnavailable
          - org.springframework.web.client.HttpServerErrorException$GatewayTimeout
    instances:
      <external-system>:
        base-config: default
```

## 呼び出しの結果の分類

Client は、外部システムの呼び出しの結果を次の四つに分ける。
再投入で回復できる結果だけを例外にしてイベント出版の `FAILED` に残し、回復しない結果は呼び出し元が業務の状態に記録する。
回復不能なエラーの扱いは[非同期処理の失敗時の再試行と回復](../../integration/async-failure-recovery.md)に従う。

| 分類           | 例                                           | Client               | circuit breaker | イベント出版 |
| -------------- | -------------------------------------------- | -------------------- | --------------- | ------------ |
| 一時障害       | 接続の失敗、タイムアウト、429、5xx           | 例外を投げる         | 失敗に数える    | `FAILED`     |
| 業務上の拒否   | カードの拒否（`201` の `status: DECLINED`）  | 拒否を表す結果を返す | 数えない        | `COMPLETED`  |
| 資格情報の不備 | 401、403                                     | 例外を投げる         | 数えない        | `FAILED`     |
| 契約の不備     | 401、403、429 以外の 4xx、契約に合わない応答 | 失敗を表す結果を返す | 数えない        | `COMPLETED`  |

- 結果は `domain.model` の型（受付、拒否、契約の不備の三つの record を持つ sealed interface の `<Operation>Outcome`）で返す。
  CommandHandler は結果を集約に記録して正常に返し、リスナーを正常終了させる。
- SDK を使う Client は、この分類のうち、結果と例外の分け方を自分の文書に持ってよい。
  `MailSenderClient` は、4xx の多くを例外にして `FAILED` に残し、回復しない拒否と契約に合わない応答だけを結果にする（[メールを送る Client](../../mail/sending.md#結果と失敗の扱い)）。
- 契約の不備は、Client が `HttpClientErrorException` を捕まえて失敗の結果に変え、状態のコードを WARN のログに残す。
- 契約に合わない応答は、`201` 以外の 2xx と 3xx、本文がない、JSON として読めない（`UnknownContentTypeException`、原因が `HttpMessageNotReadableException`）、`status` が未知かない、`chargeId` がないか空白だけの応答である。
  同じ要求を再投入しても直らないため、Client は失敗の結果に変え、状態のコードと `status` を WARN のログに残し、本文はログに出さない。
  `IllegalStateException` を投げると、どの分類にも入らない失敗が出版の `FAILED` に残り続けるため投げない。
- circuit breaker の instance は、429 以外の `HttpClientErrorException` を無視する述語を `ignore-exception-predicate` に指定する。
  Resilience4j は述語を引数のないコンストラクタで作るため、述語のクラスは `public` にする。
- `ignore-exceptions` に `HttpClientErrorException` を書かない。
  一時障害の 429 まで無視し、型の列挙では 429 だけを失敗に数えられないためである。
- `idempotent` の retry は、`retry-exceptions` に [ADR-019](../../adr/ADR-019-define-resilience-and-capacity-guardrails.md) の一時障害（接続の失敗とタイムアウト、429、502、503、504）だけを書き、継承する instance はこれを使う。
  `default`（試行 1 回）を継承する instance は、どの結果も再試行しない。

## 依存してよい型、してはいけない型

- **依存してよい型**：`java..` の標準型、`org.jspecify..`、同じモジュールの `domain.model` の外部システムのインタフェースと値オブジェクト、Spring の `RestClient`、`RestClient.Builder`、`ClientHttpRequestFactory`、`ClientHttpRequestFactoryBuilder`、`HttpClientSettings`、`HttpClientErrorException`、`HttpStatus`、`@Component`、`@Value`、Resilience4j の `@CircuitBreaker` と `@Retry`、Lombok の `@Slf4j`。
- **依存してはいけない型**：`application`、`domain.service`、`presentation.web`、`infrastructure.persistence` の型、jOOQ の API と生成型、モジュールルートの型、他モジュールの型、`@Service`、`@Transactional`。

### SDK と OpenAPI から生成した型を使うとき

HTTP の `RestClient` の代わりに、外部システムの SDK（AWS SDK など）や OpenAPI から生成した型を使ってよい。
SDK と生成した型は、Client の中だけで使う。

- **閉じ込める。** SDK と生成した型を、Client の引数、戻り値、`domain.model` の型に出さない。Client の中で Domain の型へ写す。
- **応答を検査する。** 応答は、必須の項目も `null` や型違いを許す前提で受け、検査してから Domain の型へ写す。生成した型を検査せずにそのまま返さない。検査に通らない応答は、契約の不備の結果にする。
- **依存してよい型を足す。** SDK を使う Client の「依存してよい型」に、その SDK のパッケージを足す。ほかの Client と `domain.model`、`application` には足さない。
  `MailSenderClient` と `SesV2ClientConfig` は `software.amazon.awssdk..` を、`AllowedRecipients` は `com.example.demo.shared.validation.MailAddress` を足す。
- **計測は SDK の機構に従う。** SDK の呼び出しは `RestClient` を通らないので、Boot の `http.client.requests` の計測は付かない。チェックリストの「Boot の計測が付く」は、SDK を使う Client では対象外にする（[ADR-125](../../adr/ADR-125-send-mail-with-ses-v2-api-and-fake-it-with-wiremock.md)）。

`domain.model` と `application` が外部ライブラリの型に依存すると、ArchUnit の `domainModelDependsOnlyOnAllowedTypes` と `applicationDependsOnlyOnAllowedTypes` が落ちる（[ArchUnit の規則](../architecture-tests.md)）。
`RestClient` の Client は、手書きの private record（項目は `@Nullable`）で応答を受け、検査してから Domain の型に写す。
SDK を使う Client も、同じ形にする。
SDK を使う例は、`mail` モジュールの `MailSenderClient`（AWS SDK の `SesV2Client`）である。
SDK の Client は同じパッケージの `@Configuration` が Bean として作り、タイムアウトと試行の回数をそこで設定する。
結果の分け方と設定は[メールを送る Client](../../mail/sending.md)に示す。

## 最小の例と典型的な例

最小の例は、テストの harness の外部システムに冪等性キーを付けて値を送る `HarnessGatewayClient` である（`backend/src/test/java/com/example/demo/harness/infrastructure/client/HarnessGatewayClient.java` の抜粋）。
応答を確かめて `domain.model` の `SendOutcome`（受付、拒否、契約の不備）に写し、一時障害と資格情報の不備は例外のまま投げる。
harness の Bean はアプリの部品の走査が読むベースパッケージの下のテストのコードにあるので、`@Component` の代わりに `@TestComponent` を付ける（[ADR-151](../../adr/ADR-151-remove-sample-features-and-reset-the-liquibase-baseline.md)）。

```java
/**
 * Boot の自動構成の {@code RestClient.Builder} から、接続先とタイムアウトを持つ HTTP クライアントを作る。
 *
 * @param builder 計測（トレースとメトリクス）が入った、Boot の自動構成の builder
 * @param factoryBuilder {@code spring.http.clients.imperative.*} で選んだ request factory の builder
 * @param settings {@code spring.http.clients.*} の共通設定。タイムアウトだけをこの Client の値で上書きする
 * @param baseUrl 外部システムの URL
 * @param connectTimeout 接続の確立を待つ上限
 * @param readTimeout 一回の呼び出しの応答を待つ上限
 */
/* package */ HarnessGatewayClient(
    final RestClient.Builder builder,
    final ClientHttpRequestFactoryBuilder<?> factoryBuilder,
    final HttpClientSettings settings,
    @Value("${harness-gateway.base-url}") final String baseUrl,
    @Value("${harness-gateway.connect-timeout:1s}") final Duration connectTimeout,
    @Value("${harness-gateway.read-timeout:2s}") final Duration readTimeout) {
  this.restClient =
      builder
          .baseUrl(baseUrl)
          .requestFactory(
              factoryBuilder.build(settings.withTimeouts(connectTimeout, readTimeout)))
          .build();
}

@CircuitBreaker(name = "harness-gateway")
@Retry(name = "harness-gateway")
@Override
public SendOutcome send(final UUID key, final int amount) {
  final ResponseEntity<SendReply> reply;
  try {
    reply =
        restClient
            .post()
            .uri(PATH)
            .header("Idempotency-Key", key.toString())
            .contentType(MediaType.APPLICATION_JSON)
            .body(new SendBody(amount))
            .retrieve()
            .toEntity(SendReply.class);
  } catch (HttpClientErrorException exception) {
    return clientError(exception);
  } catch (UnknownContentTypeException exception) {
    // 本文が JSON でない応答は契約に合わない。
    return contractViolation(exception.getStatusCode().value(), null);
  } catch (RestClientException exception) {
    // 本文の JSON が読めないときだけ契約の不備にする。接続の失敗、タイムアウト、5xx は一時障害として投げ直す。
    if (exception.getCause() instanceof HttpMessageNotReadableException) {
      return contractViolation(null, null);
    }
    throw exception;
  }
  return toOutcome(reply);
}
```

`clientError` は 401、403、429 を投げ直し、ほかの 4xx を契約の不備にする。
`toOutcome` は 201 と本文の `status` と `receiptId` を確かめて受付か拒否に写し、合わない応答を契約の不備にする。

本番の Client の `@Value` には既定値を書かず、`application.yaml` の値を読む。

典型的な例は、`mail` モジュールの `MailSenderClient` が SES の応答を分類し、`MailOutcome` で返す場面である（`backend/src/main/java/com/example/demo/mail/infrastructure/client/MailSenderClient.java`）。
呼ぶ側は `MailSender` に依存し、`MailSenderClient` と SDK の例外を知らない。
結果の分け方は[メールを送る Client](../../mail/sending.md)に示す。

## 対応するテスト

Client の単体テストは `testkit` の `LoopbackHttpServer`（JDK の `HttpServer`）で、リトライ、circuit breaker、イベント出版を通す結合テストと E2E は WireMock で書く。

### Client の単体テスト

Spring を起動しない JUnit のテストで、`testkit` の `LoopbackHttpServer`（JDK の `com.sun.net.httpserver.HttpServer` を包む）をループバックの空いているポートで起動し、Client に `url()` を渡す。
HTTP の本文と Domain の型の変換を確かめ、応答を遅らせたときにタイムアウトすることも同じ方法で確かめる。
冪等性キーのヘッダーも同じ方法で確かめる。
結果の分類（拒否、契約の不備の 4xx、契約に合わない応答、例外を投げる 401、403、429）も同じ方法で確かめる。
Spring を起動しないため、このテストでは `@CircuitBreaker` と `@Retry` は働かない。

例は `MailSenderClientTest` で、`LoopbackHttpServer` を SES の偽物にして、送った要求と返した `MailOutcome` を確かめる（`backend/src/test/java/com/example/demo/mail/infrastructure/client/MailSenderClientTest.java`）。

### WireMock の結合テスト

SDK を使う Client の結合テストは、`@SpringBootTest` で `testkit` の `InfrastructureContainers` が起動する共有の WireMock を指す。
例は `MailSenderClientIntegrationTest` で、`HarnessGatewayClientTest` と違い、テストごとに `WireMockServer` を起動しない。
共有の WireMock の記録は、テストごとに一意の宛先で絞って読む。
以下は `RestClient` を使う Client の手順である。

リトライ、circuit breaker、Boot の計測は、Spring のテストの中で Client を WireMock（`org.wiremock:wiremock-standalone`、`testImplementation` だけ）に向けて確かめる。
例は、テストの harness の `HarnessGatewayClientTest` である。

- `WireMockServer` を static のフィールドの初期化で起動し、`@AfterAll` で止める。
  `@RegisterExtension` の `WireMockExtension` は、Spring のコンテキストが `@DynamicPropertySource` で URL を読む時点でまだサーバを起動していないため使わない。
- `@DynamicPropertySource` で `<external-system>.base-url` を WireMock の URL に向ける。
- `http2PlainDisabled(true)` を指定する。
  JDK の `HttpClient` は平文の HTTP で HTTP/2 への upgrade（h2c）を試み、WireMock（Jetty）では本文付きの POST が切れるためである。
- compose の WireMock と同じ成功のスタブを使うときは、`usingFilesUnderDirectory("../docker/wiremock")` で読む。
  Gradle の `test` タスクは `docker/wiremock` を入力（`inputs.dir`）に宣言しているため、スタブを変えるとテストがやり直される。
- `@BeforeEach` で WireMock のスタブと受けた要求を消し、circuit breaker を `reset()` する。
- 結果の分類ごとに、試行の回数と circuit breaker の失敗の件数を確かめる。
  イベント出版の状態（`COMPLETED` か `FAILED`）は、Listener の結合テストで公開の境界のイベントから確かめる（`HarnessGatewayClientTest` の `failedPublicationIsRecoveredByResubmitOnce`）。
- テストの依存の jar の版は、compose の WireMock のイメージのタグと同じにする。

## アンチパターン

- CommandHandler や Domain Service で `RestClient` を直接使う。
- タイムアウトを設定せず、TimeLimiter だけに中断を任せる。
- CommandHandler に `@Retry` を付ける、または HTTP クライアントの再試行と重ねる。
  一回の失敗で試行の回数が掛け算で増える。
- 冪等性キーを渡さない更新の操作に `idempotent` を継承させて再試行する。
  一回の更新が二重に実行されうる。
- 冪等性キーを外部システムへ送らない。
  ロールバックやイベント出版の再投入で `charge` をもう一度呼ぶと、二重に請求する。
- 外部 API の JSON の record を `domain.model` や `application` に置く、またはインタフェースの戻り値にする。
- URL をコードに直接書く、または `base-url` に既定値を置く。
- 本番のコードに外部システムの偽物を置き、mode の設定で成功と失敗を切り替える。
- `ignore-exceptions` に `HttpClientErrorException` を書き、一時障害の 429 まで circuit breaker の失敗に数えない。
- 業務上の拒否や契約の不備を例外にして、再投入しても回復しない出版を `FAILED` に積む。
- Spring の結合テストで `WireMockExtension` を `@RegisterExtension` で登録し、`@DynamicPropertySource` から URL を読む。
- `@Service` を付ける、または名前を `Adapter` で終える。
- `application` の CommandHandler や QueryService、`domain.service`、モジュールルートの型を使う。
  Presentation のほかに処理の入口ができ、トランザクション境界が Application の外にも広がる。

## 作成時のチェックリスト

- [ ] `infrastructure.client` に置き、名前を `<ExternalSystem>Client` にする。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.externalSystemImplementationsAreClients］
- [ ] Domain のインタフェースの実装を `infrastructure` に置く。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.domainInterfacesAreImplementedInInfrastructure］
- [ ] `@Service` を付けない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.servicesResideInApplicationOrDomainService］
- [ ] 外部 API の JSON の record の名前を `Request` と `Response` で終えない。［ArchUnit で検査：ClassRoleArchTest.requestsAndResponsesArePresentationWebRecords］
- [ ] `presentation.web`、`infrastructure.persistence` に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.dependenciesPointInward］
- [ ] `application`、`domain.service`、モジュールルートの型に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.infrastructureDependsOnlyOnDomainModel］
- [ ] jOOQ の API と生成型を使わない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.databaseTechnologyApisAreOnlyUsedByPersistenceAdapters］
- [ ] `@Transactional` を付けない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.transactionalMethodsArePublicApplicationMethods］
- [ ] `@Component` を付けた package-private の class にし、URL を `@Value` で受け取る。［自分で点検］
- [ ] `RestClient` を、注入された `RestClient.Builder` から作る（`RestClient.builder()`、`RestClient.create()`、`ClientHttpRequestFactoryBuilder.jdk()` などを使わない）。［ArchUnit で検査：GeneralCodingRulesArchTest.restClientIsBuiltFromInjectedBuilder］
- [ ] 呼び出しに Boot の計測が付く（SDK を使う Client は対象外）。［テスト で検査：HarnessGatewayClientTest.successIsGuardedAndObserved］
- [ ] 接続 1 秒、呼び出し 2 秒のタイムアウトを `application.yaml` に書き、コンストラクタで受け取る。［自分で点検］
- [ ] トランザクションの中で呼ぶなら、最悪の時間を `DB_IDLE_IN_TRANSACTION_TIMEOUT_MS` より短くする。［結合テストで検査：DemoApplicationTest.externalClientWorstCaseFitsIdleInTransactionTimeout］
- [ ] 名前付きの instance の `@CircuitBreaker` と `@Retry` をメソッドに付け、`application.yaml` に設定を書く。［自分で点検］
- [ ] circuit breaker の instance に、429 以外の 4xx を無視する `ignore-exception-predicate` を指定する。［テスト で検査：HarnessGatewayClientTest.credentialErrorsAreThrownAndNotCounted］
- [ ] 業務上の拒否と契約の不備を結果で返し、一時障害と資格情報の不備を例外で投げる。［テスト で検査：MailSenderClientTest］
- [ ] 外部システムの応答を Domain の型に変換して返す。［自分で点検］
- [ ] SDK と生成した型を Client の中に閉じ、引数、戻り値、`domain.model` の型に出さない。［自分で点検（`domain.model` と `application` への流入は ArchUnit が止める：PackageByFeatureOnionArchitectureTest.domainModelDependsOnlyOnAllowedTypes、PackageByFeatureOnionArchitectureTest.applicationDependsOnlyOnAllowedTypes）］
- [ ] 応答を、必須の項目も `null` や型違いを許す前提で検査してから Domain の型へ写す。［自分で点検］
- [ ] 契約に合わない応答（契約にない状態のコード、本文がない、状態が未知、識別子がない）を契約の不備の結果にする。［テスト で検査：MailSenderClientTest］
- [ ] クラス、定数、フィールド、コンストラクタ、実装するメソッドに Javadoc を書く。［自分で点検］
- [ ] 冪等性キーを受け取る操作は、キーをヘッダーで送る。［自分で点検］
- [ ] `LoopbackHttpServer` で、HTTP の呼び出しと冪等性キーのヘッダーを確かめるテストを書く。［自分で点検］
- [ ] WireMock の結合テストで、リトライ、circuit breaker、イベント出版の状態を確かめる。［自分で点検］
- [ ] `infrastructure.client` のパッケージに `@NullMarked` の `package-info.java` を置く。［Error Prone で検査：RequireExplicitNullMarking］

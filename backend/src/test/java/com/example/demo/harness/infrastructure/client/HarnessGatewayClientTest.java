package com.example.demo.harness.infrastructure.client;

import static com.example.demo.jooq.modulith.Tables.EVENT_PUBLICATION;
import static com.example.demo.jooq.modulith.Tables.EVENT_PUBLICATION_ARCHIVE;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.example.demo.harness.HarnessModule;
import com.example.demo.harness.LedgerOpened;
import com.example.demo.harness.application.LedgerOpenedListenerExample;
import com.example.demo.harness.domain.model.HarnessGateway;
import com.example.demo.harness.domain.model.ReceiptId;
import com.example.demo.harness.domain.model.SendOutcome;
import com.example.demo.shared.eventresubmission.EventPublicationResubmitOnce;
import com.example.demo.shared.eventresubmission.EventPublicationResubmitOnce.Target;
import com.example.demo.testkit.AsTenant;
import com.example.demo.testkit.CleanGeneratedTablesExtension;
import com.example.demo.testkit.SharedTestConfiguration;
import com.example.demo.testkit.idempotency.ListenerId;
import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.client.ResponseDefinitionBuilder;
import com.github.tomakehurst.wiremock.client.WireMock;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import com.github.tomakehurst.wiremock.http.Fault;
import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import io.github.resilience4j.retry.Retry;
import io.github.resilience4j.retry.RetryRegistry;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import org.awaitility.Awaitility;
import org.jooq.DSLContext;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Import;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.HttpServerErrorException;
import org.springframework.web.client.ResourceAccessException;

/**
 * 外部システムの Client の形（Boot の builder の計測、Resilience4j の circuit breaker と retry）が、application.yaml の
 * {@code default} の設定で ADR-019 と ADR-072 のとおりに動くことを、テスト専用の harness の Client と WireMock で確かめる。
 *
 * <p>instance は本番の外部システムの Client と同じく {@code default} を継承し、429 以外の 4xx を失敗に数えない述語だけを足す。
 *
 * <p>{@link LedgerOpened} を受けて Client を呼ぶリスナーも置き、一時障害で {@code FAILED} に残った出版が、手での 1 回の再投入（{@link
 * EventPublicationResubmitOnce}）で回復することを、本物の Client を通して確かめる。リスナーの処理はコミットされるため、各テストの後に全テーブルを消す。
 */
@SpringBootTest(
    properties = {
      "resilience4j.circuitbreaker.instances.harness-gateway.base-config=default",
      "resilience4j.circuitbreaker.instances.harness-gateway.ignore-exception-predicate="
          + "com.example.demo.harness.infrastructure.client.IgnoredClientErrorPredicate",
      "resilience4j.retry.instances.harness-gateway.base-config=default",
      "harness-gateway.read-timeout=1s",
      // ロックが残っても、手での 1 回の再投入が application.yaml の PT10M まで待たずに失敗するようにする。
      // lock-at-most-for は interval より長くする必要があるため、定期の実行を無効にしたまま interval も短くする。
      "event-publication.resubmission.interval=PT2S",
      "event-publication.resubmission.lock-at-most-for=PT5S",
      "event-publication.resubmit-once.completion-timeout=PT15S"
    })
@Import({
  SharedTestConfiguration.class,
  HarnessModule.class,
  HarnessGatewayModule.class,
  HarnessGatewayClientTest.LedgerOpenedGatewayListener.class
})
@ExtendWith(CleanGeneratedTablesExtension.class)
class HarnessGatewayClientTest {

  /** Resilience4j の instance の名前。 */
  private static final String INSTANCE = "harness-gateway";

  /** 外部システムが採番する受付の識別子。 */
  private static final String RECEIPT_ID = "receipt-1";

  /** 出版の状態を待つ上限。 */
  private static final Duration AWAIT_LIMIT = Duration.ofSeconds(10);

  /** 外部システムの代わりの WireMock。Spring のコンテキストが URL を読むより前に起動するため、static の初期化で起動する。 */
  private static final WireMockServer WIREMOCK = startWireMock();

  /** Resilience4j の aspect を通る Client。 */
  @Autowired private HarnessGateway gateway;

  /** circuit breaker を読む。 */
  @Autowired private CircuitBreakerRegistry circuitBreakerRegistry;

  /** retry を読む。 */
  @Autowired private RetryRegistry retryRegistry;

  /** Boot の計測の記録先。 */
  @Autowired private MeterRegistry meterRegistry;

  /** 手での 1 回の再投入。 */
  @Autowired private EventPublicationResubmitOnce resubmitOnce;

  /** イベントを出版する。 */
  @Autowired private ApplicationEventPublisher publisher;

  /** 出版を書くトランザクション。 */
  @Autowired private TransactionTemplate transactions;

  /** 元帳を入れ、出版の状態を読む jOOQ のコンテキスト。 */
  @Autowired private DSLContext dsl;

  /** harness の circuit breaker。 */
  private CircuitBreaker circuitBreaker;

  /** WireMock を止める。 */
  @AfterAll
  static void stopWireMock() {
    WIREMOCK.stop();
  }

  /** Client の接続先を WireMock に向ける。 */
  @DynamicPropertySource
  /* package */ static void gatewayUrl(final DynamicPropertyRegistry registry) {
    registry.add("harness-gateway.base-url", WIREMOCK::baseUrl);
  }

  /** テストの順序に依存しないよう、スタブと受けた要求を消し、circuit breaker を閉じて件数を消す。 */
  @BeforeEach
  void reset() {
    WIREMOCK.resetAll();
    circuitBreaker = circuitBreakerRegistry.circuitBreaker(INSTANCE);
    circuitBreaker.reset();
  }

  @Test
  @DisplayName(
      "成功した呼び出しは、受付の識別子を返し、circuit breaker と retry が 1 件ずつ数え、http.client.requests に 1 件記録され、冪等性キーを 1 回送る")
  void successIsGuardedAndObserved() {
    stub(accepted());
    final Retry retry = retryRegistry.retry(INSTANCE);
    final long retryBefore = retry.getMetrics().getNumberOfSuccessfulCallsWithoutRetryAttempt();
    final long observedBefore = requestCount("201");
    final UUID key = UUID.randomUUID();

    assertThat(gateway.send(key, 1)).isEqualTo(new SendOutcome.Accepted(new ReceiptId(RECEIPT_ID)));

    assertThat(circuitBreaker.getMetrics().getNumberOfSuccessfulCalls()).isEqualTo(1);
    assertThat(retry.getMetrics().getNumberOfSuccessfulCallsWithoutRetryAttempt())
        .isEqualTo(retryBefore + 1);
    assertThat(requestCount("201")).as("http.client.requests").isEqualTo(observedBefore + 1);
    WIREMOCK.verify(
        1,
        WireMock.postRequestedFor(WireMock.urlEqualTo(HarnessGatewayClient.PATH))
            .withHeader("Idempotency-Key", WireMock.equalTo(key.toString())));
  }

  @Test
  @DisplayName("5xx は再試行せず 1 回だけ呼び、circuit breaker が失敗に数える")
  void serverErrorIsCalledOnceAndCounted() {
    stub(WireMock.serviceUnavailable());

    assertThatThrownBy(() -> gateway.send(UUID.randomUUID(), 1))
        .isInstanceOf(HttpServerErrorException.class);

    assertThat(circuitBreaker.getMetrics().getNumberOfFailedCalls()).isEqualTo(1);
    WIREMOCK.verify(1, WireMock.postRequestedFor(WireMock.urlEqualTo(HarnessGatewayClient.PATH)));
  }

  @Test
  @DisplayName("接続が切られれば、再試行せず 1 回だけ呼び、circuit breaker が失敗に数える")
  void connectionResetIsCalledOnceAndCounted() {
    stub(WireMock.aResponse().withFault(Fault.CONNECTION_RESET_BY_PEER));

    assertThatThrownBy(() -> gateway.send(UUID.randomUUID(), 1))
        .isInstanceOf(ResourceAccessException.class);

    assertThat(circuitBreaker.getMetrics().getNumberOfFailedCalls()).isEqualTo(1);
    WIREMOCK.verify(1, WireMock.postRequestedFor(WireMock.urlEqualTo(HarnessGatewayClient.PATH)));
  }

  @Test
  @DisplayName("応答が read-timeout を超えれば、ResourceAccessException で失敗に数える")
  void slowReplyTimesOut() {
    stub(WireMock.ok().withFixedDelay(2_000));

    assertThatThrownBy(() -> gateway.send(UUID.randomUUID(), 1))
        .isInstanceOf(ResourceAccessException.class);

    assertThat(circuitBreaker.getMetrics().getNumberOfFailedCalls()).isEqualTo(1);
  }

  @Test
  @DisplayName("default の最小の呼び出し数だけ続けて失敗すると open になり、次の呼び出しは外部システムを呼ばずに断る")
  void consecutiveFailuresOpenCircuitBreaker() {
    stub(WireMock.serviceUnavailable());
    final int callsToOpen = circuitBreaker.getCircuitBreakerConfig().getMinimumNumberOfCalls();

    for (int call = 0; call < callsToOpen; call++) {
      assertThatThrownBy(() -> gateway.send(UUID.randomUUID(), 1))
          .isInstanceOf(HttpServerErrorException.class);
    }

    assertThat(circuitBreaker.getState())
        .as("%d 回の失敗の後の circuit breaker", callsToOpen)
        .isEqualTo(CircuitBreaker.State.OPEN);
    assertThatThrownBy(() -> gateway.send(UUID.randomUUID(), 1))
        .isInstanceOf(CallNotPermittedException.class);
    WIREMOCK.verify(
        callsToOpen, WireMock.postRequestedFor(WireMock.urlEqualTo(HarnessGatewayClient.PATH)));
  }

  @ParameterizedTest(name = "{0}")
  @ValueSource(ints = {401, 403})
  @DisplayName("資格情報の不備の 401 と 403 は、例外を投げ、続けても circuit breaker が失敗に数えず閉じたままで、再試行もしない")
  void credentialErrorsAreThrownAndNotCounted(final int status) {
    stub(WireMock.status(status));
    final int calls = circuitBreaker.getCircuitBreakerConfig().getMinimumNumberOfCalls();

    for (int call = 0; call < calls; call++) {
      assertThatThrownBy(() -> gateway.send(UUID.randomUUID(), 1))
          .isInstanceOf(HttpClientErrorException.class);
    }

    assertThat(circuitBreaker.getMetrics().getNumberOfFailedCalls()).isZero();
    assertThat(circuitBreaker.getState()).isEqualTo(CircuitBreaker.State.CLOSED);
    WIREMOCK.verify(
        calls, WireMock.postRequestedFor(WireMock.urlEqualTo(HarnessGatewayClient.PATH)));
  }

  @ParameterizedTest(name = "{0}")
  @ValueSource(ints = {400, 404, 409, 422})
  @DisplayName("401、403、429 以外の 4xx は、契約の不備の結果を返し、circuit breaker が失敗に数えず、再試行もしない")
  void contractErrorsReturnInvalid(final int status) {
    stub(WireMock.status(status));

    assertThat(gateway.send(UUID.randomUUID(), 1)).isEqualTo(new SendOutcome.Invalid());

    assertThat(circuitBreaker.getMetrics().getNumberOfFailedCalls()).isZero();
    WIREMOCK.verify(1, WireMock.postRequestedFor(WireMock.urlEqualTo(HarnessGatewayClient.PATH)));
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("contractViolations")
  @DisplayName("契約に合わない応答は、契約の不備の結果を返し、circuit breaker が失敗に数えない")
  void contractViolationsReturnInvalid(
      final String name, final ResponseDefinitionBuilder response) {
    stub(response);

    assertThat(gateway.send(UUID.randomUUID(), 1)).as(name).isEqualTo(new SendOutcome.Invalid());

    assertThat(circuitBreaker.getMetrics().getNumberOfFailedCalls()).as(name).isZero();
  }

  private static Stream<Arguments> contractViolations() {
    return Stream.of(
        Arguments.of("201 以外の 2xx", reply(200, "ACCEPTED", RECEIPT_ID)),
        Arguments.of("本文がない", WireMock.status(201)),
        Arguments.of("JSON でない本文", WireMock.status(201).withBody("accepted")),
        Arguments.of(
            "読めない JSON",
            WireMock.status(201).withHeader("Content-Type", "application/json").withBody("{")),
        Arguments.of("未知の状態", reply(201, "PENDING", RECEIPT_ID)),
        Arguments.of("空白だけの受付の識別子", reply(201, "ACCEPTED", " ")));
  }

  @Test
  @DisplayName("外部システムが拒否した応答は、拒否の結果を返す")
  void rejectedReplyReturnsRejected() {
    stub(reply(201, "REJECTED", RECEIPT_ID));

    assertThat(gateway.send(UUID.randomUUID(), 1)).isEqualTo(new SendOutcome.Rejected());
  }

  @Test
  @DisplayName("429 は一時障害なので、circuit breaker が失敗に数える")
  void tooManyRequestsIsCounted() {
    stub(WireMock.status(429));

    assertThatThrownBy(() -> gateway.send(UUID.randomUUID(), 1))
        .isInstanceOf(HttpClientErrorException.TooManyRequests.class);

    assertThat(circuitBreaker.getMetrics().getNumberOfFailedCalls()).isEqualTo(1);
  }

  @ParameterizedTest(name = "{0}")
  @ValueSource(strings = {"5xx", "timeout"})
  @DisplayName(
      "リスナーから呼んで一時障害で FAILED、attempts 1 に残った出版は、手での 1 回の再投入で attempts 2 の COMPLETED になり、同じ冪等性キーで 2 回呼ぶ")
  void failedPublicationIsRecoveredByResubmitOnce(final String failure) {
    final LedgerOpened event =
        (LedgerOpened) new LedgerOpenedListenerExample(dsl).prepare(AsTenant.TENANT);
    stub(
        "5xx".equals(failure)
            ? WireMock.serviceUnavailable()
            : WireMock.ok().withFixedDelay(2_000));

    // 1. 一時障害：出版は FAILED、attempts 1。
    transactions.executeWithoutResult(status -> publisher.publishEvent(event));
    Awaitility.await("ledger=" + event.ledgerId() + " の FAILED の出版")
        .atMost(AWAIT_LIMIT)
        .until(this::gatewayPublications, List.of("FAILED attempts=1")::equals);

    // 2. 外部システムを成功に戻し、本番と同じくトランザクションの外から 1 回の再投入を呼ぶ。リスナーの完了まで待ってから戻る。
    WIREMOCK.resetMappings();
    stub(accepted());
    assertThat(resubmitOnce.run(new Target.Policy("default")).succeeded())
        .as("ledger=%s の 1 回の再投入の結果", event.ledgerId())
        .isTrue();

    assertThat(gatewayPublications())
        .as("ledger=%s の再投入の後の出版", event.ledgerId())
        .containsExactly("COMPLETED attempts=2");
    WIREMOCK.verify(
        2,
        WireMock.postRequestedFor(WireMock.urlEqualTo(HarnessGatewayClient.PATH))
            .withHeader("Idempotency-Key", WireMock.equalTo(event.ledgerId().toString())));
  }

  /** {@link LedgerOpenedGatewayListener} の出版の状態と試行の回数。未完了の行と archive の行を並べる。 */
  private List<String> gatewayPublications() {
    final String listener = ListenerId.forListener(LedgerOpenedGatewayListener.class).value();
    return dsl.select(EVENT_PUBLICATION.STATUS, EVENT_PUBLICATION.COMPLETION_ATTEMPTS)
        .from(EVENT_PUBLICATION)
        .where(EVENT_PUBLICATION.LISTENER_ID.eq(listener))
        .unionAll(
            dsl.select(
                    EVENT_PUBLICATION_ARCHIVE.STATUS, EVENT_PUBLICATION_ARCHIVE.COMPLETION_ATTEMPTS)
                .from(EVENT_PUBLICATION_ARCHIVE)
                .where(EVENT_PUBLICATION_ARCHIVE.LISTENER_ID.eq(listener)))
        .fetch(row -> row.value1() + " attempts=" + row.value2());
  }

  /** 契約に合う受付の応答。 */
  private static ResponseDefinitionBuilder accepted() {
    return reply(201, "ACCEPTED", RECEIPT_ID);
  }

  /** JSON の本文の応答。 */
  private static ResponseDefinitionBuilder reply(
      final int status, final String replyStatus, final String receiptId) {
    return WireMock.status(status)
        .withHeader("Content-Type", "application/json")
        .withBody("{\"receiptId\":\"" + receiptId + "\",\"status\":\"" + replyStatus + "\"}");
  }

  private static void stub(final ResponseDefinitionBuilder response) {
    WIREMOCK.stubFor(
        WireMock.post(WireMock.urlEqualTo(HarnessGatewayClient.PATH)).willReturn(response));
  }

  /** 送り先の {@code http.client.requests} の件数を返す。まだ記録がなければ 0 を返す。 */
  private long requestCount(final String status) {
    final Timer timer =
        meterRegistry
            .find("http.client.requests")
            .tag("uri", HarnessGatewayClient.PATH)
            .tag("status", status)
            .timer();
    return timer == null ? 0 : timer.count();
  }

  /**
   * WireMock を起動し、1 回呼んでから返す。
   *
   * <p>最初の要求はクラスの読み込みで遅く、短くした read-timeout を超えるため、テストより先に呼ぶ。
   */
  private static WireMockServer startWireMock() {
    final WireMockServer server =
        new WireMockServer(
            WireMockConfiguration.wireMockConfig()
                .dynamicPort()
                // compose の WireMock と同じく、平文の HTTP/2 への upgrade を止める。
                .http2PlainDisabled(true));
    server.start();
    server.stubFor(WireMock.any(WireMock.anyUrl()).willReturn(WireMock.ok()));
    try (HttpClient client = HttpClient.newHttpClient()) {
      client.send(
          HttpRequest.newBuilder(URI.create(server.baseUrl() + "/warm-up")).build(),
          HttpResponse.BodyHandlers.discarding());
    } catch (IOException e) {
      throw new UncheckedIOException("WireMock を準備できない", e);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException("WireMock の準備の途中で割り込まれた", e);
    }
    server.resetAll();
    return server;
  }

  /** 開いた元帳の公開ID を冪等性キーにして、外部システムを Client で呼ぶリスナー。 */
  // @ApplicationModuleListener のトランザクションの proxy を作るため final にしない。
  /* package */ static class LedgerOpenedGatewayListener {

    /** Resilience4j の aspect を通る Client。 */
    private final HarnessGateway gateway;

    /* package */ LedgerOpenedGatewayListener(final HarnessGateway gateway) {
      this.gateway = gateway;
    }

    /** イベントの元帳の公開ID で外部システムを呼ぶ。 */
    @ApplicationModuleListener
    public void on(final LedgerOpened event) {
      gateway.send(event.ledgerId(), 1);
    }
  }
}

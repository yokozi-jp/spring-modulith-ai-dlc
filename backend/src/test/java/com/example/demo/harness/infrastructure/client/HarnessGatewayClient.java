package com.example.demo.harness.infrastructure.client;

import com.example.demo.harness.domain.model.HarnessGateway;
import com.example.demo.harness.domain.model.ReceiptId;
import com.example.demo.harness.domain.model.SendOutcome;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import io.github.resilience4j.retry.annotation.Retry;
import java.time.Duration;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.http.client.ClientHttpRequestFactoryBuilder;
import org.springframework.boot.http.client.HttpClientSettings;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.UnknownContentTypeException;

/**
 * harness の外部システムを HTTP で呼ぶ Client。外部システムの Client と同じく、Boot の自動構成の builder から作り、circuit breaker と
 * retry を {@code harness-gateway} の instance で掛ける。
 *
 * <p>結果は ADR-072 の四つの分類に分ける。契約に合う応答は、201 で、JSON の本文に空でない {@code receiptId} と {@code ACCEPTED} か
 * {@code REJECTED} の {@code status} を持つ。拒否と契約の不備（401、403、429 以外の 4xx と、契約に合わない応答）は結果で返す。
 * 一時障害（接続の失敗、タイムアウト、429、5xx）と資格情報の不備（401、403）は例外を投げる。circuit breaker が数える失敗は、テストが設定する {@code
 * ignore-exception-predicate} で選ぶ。
 */
@Slf4j
@TestComponent
class HarnessGatewayClient implements HarnessGateway {

  /** 送り先のパス。 */
  /* package */ static final String PATH = "/v1/harness";

  /** 外部システムが受け付けたときの状態。 */
  private static final String ACCEPTED = "ACCEPTED";

  /** 外部システムが拒否したときの状態。 */
  private static final String REJECTED = "REJECTED";

  /** 外部システムを呼ぶ HTTP クライアント。 */
  private final RestClient restClient;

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

  /** 4xx を分類する。資格情報の不備（401、403）と流量の制限（429）は投げ直し、それ以外は契約の不備の結果にする。 */
  private static SendOutcome clientError(final HttpClientErrorException exception) {
    final int status = exception.getStatusCode().value();
    if (status == HttpStatus.UNAUTHORIZED.value()
        || status == HttpStatus.FORBIDDEN.value()
        || status == HttpStatus.TOO_MANY_REQUESTS.value()) {
      throw exception;
    }
    log.atWarn()
        .addKeyValue("http.response.status_code", status)
        .log("Harness gateway rejected the request as a contract error");
    return new SendOutcome.Invalid();
  }

  /** 応答が契約に合うかを確かめ、受付か拒否の結果に変える。合わなければ契約の不備にする。 */
  private static SendOutcome toOutcome(final ResponseEntity<SendReply> response) {
    final int httpStatus = response.getStatusCode().value();
    final SendReply reply = response.getBody();
    if (httpStatus != HttpStatus.CREATED.value() || reply == null) {
      return contractViolation(httpStatus, reply == null ? null : reply.status());
    }
    if (REJECTED.equals(reply.status())) {
      return new SendOutcome.Rejected();
    }
    final String receiptId = reply.receiptId();
    if (!ACCEPTED.equals(reply.status()) || receiptId == null) {
      return contractViolation(httpStatus, reply.status());
    }
    try {
      return new SendOutcome.Accepted(new ReceiptId(receiptId));
    } catch (IllegalArgumentException exception) {
      // 空白だけの識別子も契約に合わない。
      return contractViolation(httpStatus, reply.status());
    }
  }

  /** 契約に合わない応答を、本文を出さずに記録し、契約の不備の結果を返す。 */
  private static SendOutcome contractViolation(
      final @Nullable Integer httpStatus, final @Nullable String replyStatus) {
    log.atWarn()
        .addKeyValue("http.response.status_code", httpStatus)
        .addKeyValue("reply.status", replyStatus)
        .log("Harness gateway reply violated the contract");
    return new SendOutcome.Invalid();
  }

  /**
   * 送る API の本文。
   *
   * @param amount 送る値
   */
  private record SendBody(int amount) {}

  /**
   * 送る API が返す本文。
   *
   * @param receiptId 外部システムが採番した受付の識別子
   * @param status 受付の状態
   */
  private record SendReply(@Nullable String receiptId, @Nullable String status) {}
}

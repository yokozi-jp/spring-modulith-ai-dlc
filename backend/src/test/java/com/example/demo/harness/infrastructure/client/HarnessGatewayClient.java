package com.example.demo.harness.infrastructure.client;

import com.example.demo.harness.domain.model.HarnessGateway;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import io.github.resilience4j.retry.annotation.Retry;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.http.client.ClientHttpRequestFactoryBuilder;
import org.springframework.boot.http.client.HttpClientSettings;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;

/**
 * harness の外部システムを HTTP で呼ぶ Client。外部システムの Client と同じく、Boot の自動構成の builder から作り、circuit breaker と
 * retry を {@code harness-gateway} の instance で掛ける。
 *
 * <p>4xx と 5xx は例外のまま投げる。circuit breaker が数える失敗は、テストが設定する {@code ignore-exception-predicate} で選ぶ。
 */
@TestComponent
public class HarnessGatewayClient implements HarnessGateway {

  /** 送り先のパス。 */
  /* package */ static final String PATH = "/v1/harness";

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
  public void send(final UUID key, final int amount) {
    restClient
        .post()
        .uri(PATH)
        .header("Idempotency-Key", key.toString())
        .contentType(MediaType.APPLICATION_JSON)
        .body(Map.of("amount", amount))
        .retrieve()
        .toBodilessEntity();
  }
}

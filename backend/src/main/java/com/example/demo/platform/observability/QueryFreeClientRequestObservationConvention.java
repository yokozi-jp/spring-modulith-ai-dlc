package com.example.demo.platform.observability;

import io.micrometer.common.KeyValue;
import java.util.regex.Pattern;
import org.springframework.http.client.observation.ClientRequestObservationContext;
import org.springframework.http.client.observation.DefaultClientRequestObservationConvention;
import org.springframework.stereotype.Component;

/**
 * 送信の HTTP の observation の {@code http.url} と {@code uri} から、クエリ、fragment、userinfo を落とす（ADR-140）。
 *
 * <p>Spring の既定は {@code ?api_key=...} や {@code user:password@} のような部分をそのまま入れ、span と {@code
 * http.client.requests} の tag に載せる。 Boot の {@code RestClient.Builder} と {@code RestTemplateBuilder}
 * が、この Bean を使う。 Bean があると {@code management.observations.http.client.requests.name} は効かず、名前は既定の
 * {@code http.client.requests} になる。
 */
@Component
final class QueryFreeClientRequestObservationConvention
    extends DefaultClientRequestObservationConvention {

  /** {@code ://} の直後の {@code user:password@}、または最初の {@code ?} か {@code #} から末尾まで。改行を含む値でも落とす。 */
  private static final Pattern SECRET_PARTS = Pattern.compile("(?s)(?<=://)[^/?#]*@|[?#].*");

  @Override
  protected KeyValue uri(final ClientRequestObservationContext context) {
    return withoutSecrets(super.uri(context));
  }

  @Override
  protected KeyValue requestUri(final ClientRequestObservationContext context) {
    return withoutSecrets(super.requestUri(context));
  }

  private static KeyValue withoutSecrets(final KeyValue keyValue) {
    return KeyValue.of(keyValue.getKey(), SECRET_PARTS.matcher(keyValue.getValue()).replaceAll(""));
  }
}

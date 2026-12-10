package com.example.demo.platform.security;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.ServletException;
import java.io.IOException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.util.unit.DataSize;

/** {@link RequestBodySizeLimitFilter} が拒否する要求と通す要求を、Spring を起動せずに検証する。 */
class RequestBodySizeLimitFilterTest {

  /** 上限。 */
  private static final int LIMIT = 100;

  /** {@code /api/**} の中の path。 */
  private static final String LEDGERS = "/api/v1/ledgers";

  /** 検査する filter。 */
  private final RequestBodySizeLimitFilter filter =
      new RequestBodySizeLimitFilter(
          PathPatternRequestMatcher.withDefaults().matcher("/api/**"), DataSize.ofBytes(LIMIT));

  /** filter の後ろの処理。呼ばれると要求を記録する。 */
  private final MockFilterChain chain = new MockFilterChain();

  /** filter が書いた応答。 */
  private final MockHttpServletResponse response = new MockHttpServletResponse();

  @ParameterizedTest
  @ValueSource(strings = {"POST", "PUT", "PATCH", "DELETE"})
  @DisplayName("上限ちょうどの本文は通す")
  void passesBodyAtLimit(final String method) throws ServletException, IOException {
    doFilter(request(method, LEDGERS, LIMIT));

    assertPassed();
  }

  @ParameterizedTest
  @ValueSource(strings = {"POST", "PUT", "PATCH", "DELETE"})
  @DisplayName("上限より 1 バイト多い本文は 413 にする")
  void rejectsBodyOverLimit(final String method) throws ServletException, IOException {
    doFilter(request(method, LEDGERS, LIMIT + 1));

    assertRejected(413);
  }

  @Test
  @DisplayName("Content-Length のない chunked の本文は 411 にする")
  void rejectsChunkedBody() throws ServletException, IOException {
    final MockHttpServletRequest request = request("POST", LEDGERS, -1);
    request.addHeader("Transfer-Encoding", "chunked");

    doFilter(request);

    assertRejected(411);
  }

  @Test
  @DisplayName("本文のない更新は通す")
  void passesUpdateWithoutBody() throws ServletException, IOException {
    doFilter(request("POST", LEDGERS, -1));

    assertPassed();
  }

  @Test
  @DisplayName("GET は大きさを検査しない")
  void passesGet() throws ServletException, IOException {
    doFilter(request("GET", LEDGERS, LIMIT + 1));

    assertPassed();
  }

  @Test
  @DisplayName("/api/** の外は検査しない")
  void passesOutsideApi() throws ServletException, IOException {
    doFilter(request("POST", "/logout", LIMIT + 1));

    assertPassed();
  }

  private static MockHttpServletRequest request(
      final String method, final String path, final int contentLength) {
    final MockHttpServletRequest request = new MockHttpServletRequest(method, path);
    request.setRequestURI(path);
    if (contentLength >= 0) {
      request.setContent(new byte[contentLength]);
    }
    return request;
  }

  private void doFilter(final MockHttpServletRequest request) throws ServletException, IOException {
    filter.doFilter(request, response, chain);
  }

  private void assertPassed() {
    assertThat(chain.getRequest()).isNotNull();
    assertThat(response.getStatus()).isEqualTo(200);
  }

  private void assertRejected(final int status) {
    assertThat(chain.getRequest()).isNull();
    assertThat(response.getStatus()).isEqualTo(status);
    assertThat(response.isCommitted()).isTrue();
  }
}

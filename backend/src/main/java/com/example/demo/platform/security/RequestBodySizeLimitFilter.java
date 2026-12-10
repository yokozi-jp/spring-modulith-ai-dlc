package com.example.demo.platform.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Set;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.util.unit.DataSize;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * {@code /api/**} の更新系の要求の本文が上限を超えるとき、Jackson が読む前に 413 で拒否する。
 *
 * <p>本文を持つのに {@code Content-Length} がない要求（chunked）は、大きさを読む前に知れないので 411 にする。 どちらも {@code sendError}
 * で返し、{@code ApiErrorController} が Problem Details にする。
 */
final class RequestBodySizeLimitFilter extends OncePerRequestFilter {

  /** 本文を持ちうる method。 */
  private static final Set<String> BODY_METHODS = Set.of("POST", "PUT", "PATCH", "DELETE");

  /** 検査する path。 */
  private final RequestMatcher apiRequests;

  /** 許す本文の最大のバイト数。 */
  private final long maxBytes;

  /* package */ RequestBodySizeLimitFilter(final RequestMatcher apiRequests, final DataSize max) {
    super();
    this.apiRequests = apiRequests;
    this.maxBytes = max.toBytes();
  }

  @Override
  protected void doFilterInternal(
      final HttpServletRequest request,
      final HttpServletResponse response,
      final FilterChain filterChain)
      throws ServletException, IOException {
    if (!BODY_METHODS.contains(request.getMethod()) || !apiRequests.matches(request)) {
      filterChain.doFilter(request, response);
      return;
    }
    // ponytail: HTTP/1.1 の枠組みだけを前提にする。HTTP/2 は Transfer-Encoding を持たず Content-Length も任意なので、
    // 有効にするときは getInputStream を数える wrapper に替える。
    if (request.getHeader(HttpHeaders.TRANSFER_ENCODING) != null) {
      response.sendError(HttpStatus.LENGTH_REQUIRED.value());
    } else if (request.getContentLengthLong() > maxBytes) {
      response.sendError(HttpStatus.CONTENT_TOO_LARGE.value());
    } else {
      filterChain.doFilter(request, response);
    }
  }
}

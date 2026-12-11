package com.example.demo.platform.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.constraints.NotNull;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import lombok.extern.slf4j.Slf4j;
import org.hibernate.validator.constraints.time.DurationMin;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.health.actuate.endpoint.HealthEndpoint;
import org.springframework.boot.security.autoconfigure.actuate.web.servlet.EndpointRequest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.oauth2.client.oidc.web.logout.OidcClientInitiatedLogoutSuccessHandler;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestCustomizers;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestResolver;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.header.HeaderWriterFilter;
import org.springframework.security.web.header.writers.CrossOriginResourcePolicyHeaderWriter.CrossOriginResourcePolicy;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;
import org.springframework.security.web.savedrequest.NullRequestCache;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.util.unit.DataSize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.servlet.HandlerExceptionResolver;

/**
 * アプリケーション全体のセキュリティ設定。
 *
 * <p>独自の {@link SecurityFilterChain} を定義すると Actuator の ManagementWebSecurityAutoConfiguration
 * が後退し、Actuator を含む全リクエストをこの Chain が制御する。
 *
 * <p>ALB、ECS、コンテナの healthcheck は liveness と readiness の probe だけを未認証で叩くため、この二つだけを認証不要にする。 {@code
 * /actuator/health} のルートとそれ以外の health 配下は、ログイン済みでも誰にも許可しない（ADR-061）。 probe のパスは明示しているため、{@code
 * management.endpoints.web.base-path} を変えたらここも直す。 拒否する側は {@link EndpointRequest#to}
 * でエンドポイントクラスから解決する。
 *
 * <p>{@link HttpSecurity} と MVC の {@code handlerExceptionResolver} は servlet の Web アプリにしかないため、この設定も
 * servlet のときだけ登録する。手での 1 回の再投入は {@code spring.main.web-application-type=none}
 * で起動し、登録すると起動に失敗する（ADR-079）。 {@code ResubmitOnceStartupTest} が確かめる。
 */
@Slf4j
@Configuration
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@EnableConfigurationProperties({
  SecurityConfig.SessionLifetimeProperties.class,
  SecurityConfig.HttpProperties.class
})
public class SecurityConfig {

  /**
   * SPA が読む CSRF の Cookie の名前。frontend の packages/api/src/csrf.ts と ZAP の script と同じ値にする（ADR-066）。
   */
  private static final String CSRF_COOKIE_NAME = "__Host-XSRF-TOKEN";

  /** CSRF の Cookie を __Host- の条件（Secure、Path=/、Domain なし）と SameSite=Lax で発行する。 */
  private static CookieCsrfTokenRepository csrfTokenRepository() {
    final CookieCsrfTokenRepository repository = CookieCsrfTokenRepository.withHttpOnlyFalse();
    repository.setCookieName(CSRF_COOKIE_NAME);
    // __Host- は Path=/ を要求する。context path の既定に頼らず明示する。
    repository.setCookiePath("/");
    // ローカルの HTTP でも Secure を付ける。Chromium と Firefox は http://localhost の Secure の Cookie
    // を受け付けるが、Safari は受け付けない（ADR-066）。
    repository.setCookieCustomizer(cookie -> cookie.secure(true).sameSite("Lax"));
    return repository;
  }

  /** OAuth2 認可リクエストへ PKCE（S256）の challenge と verifier を追加する。 */
  @Bean
  public OAuth2AuthorizationRequestResolver authorizationRequestResolver(
      final ClientRegistrationRepository clientRegistrationRepository) {
    final DefaultOAuth2AuthorizationRequestResolver resolver =
        new DefaultOAuth2AuthorizationRequestResolver(
            clientRegistrationRepository, "/oauth2/authorization");
    resolver.setAuthorizationRequestCustomizer(OAuth2AuthorizationRequestCustomizers.withPkce());
    return resolver;
  }

  /** セキュリティフィルタチェーンを構築する。 */
  @Bean
  @SuppressWarnings("PMD.SignatureDeclareThrowsException")
  public SecurityFilterChain securityFilterChain(
      final HttpSecurity http,
      final ClientRegistrationRepository clientRegistrationRepository,
      final OAuth2AuthorizationRequestResolver authorizationRequestResolver,
      @Qualifier("handlerExceptionResolver") final HandlerExceptionResolver handlerExceptionResolver,
      final Clock clock,
      final SessionLifetimeProperties sessionLifetime,
      final HttpProperties httpProperties)
      throws Exception {
    final OidcClientInitiatedLogoutSuccessHandler logoutSuccessHandler =
        new OidcClientInitiatedLogoutSuccessHandler(clientRegistrationRepository);
    final RequestMatcher apiRequests = PathPatternRequestMatcher.withDefaults().matcher("/api/**");
    final AccessDeniedHandler apiAccessDenied =
        (request, response, exception) ->
            resolveOrSendError(
                handlerExceptionResolver, request, response, exception, HttpStatus.FORBIDDEN);
    logoutSuccessHandler.setPostLogoutRedirectUri("{baseUrl}/logged-out");

    // 巨大な本文を認証より前に拒否する。入口の設定が抜けても守る。
    // 413 と 411 の応答にもセキュリティ header を付けるため、HeaderWriterFilter の後ろに置く。
    http.addFilterAfter(
        new RequestBodySizeLimitFilter(apiRequests, httpProperties.maxRequestBodySize()),
        HeaderWriterFilter.class);
    // 期限を過ぎたセッションの認証を、後の filter（テナントの選択、MDC の利用者の ID）に見せないため、認証を読む前に無効にする。
    http.addFilterBefore(
        new AbsoluteSessionTimeoutFilter(clock, sessionLifetime.maxLifetime()),
        SecurityContextHolderFilter.class);
    http.authorizeHttpRequests(auth ->
            auth
                // ALB、ECS、コンテナの healthcheck が未認証で叩く probe だけを許可する。
                .requestMatchers("/actuator/health/liveness", "/actuator/health/readiness")
                .permitAll()
                // ルートの集約やコンポーネント別の health は、ログイン済みでも拒否する。
                .requestMatchers(EndpointRequest.to(HealthEndpoint.class))
                .denyAll()
                // OAuth2 の認可開始・コールバックとエラー表示。
                .requestMatchers("/oauth2/**", "/login/**", "/error")
                .permitAll()
                // API ドキュメント（OpenAPI JSON / Swagger UI）。
                // 本番では springdoc.*.enabled=false でエンドポイント自体を無効化する前提。
                .requestMatchers(
                    "/v3/api-docs", "/v3/api-docs/**", "/swagger-ui.html", "/swagger-ui/**")
                .permitAll()
                // 上記以外はすべて認証必須。テナントを選ぶ前の業務の API は、tenancy の TenantSecurityCustomizer
                // が足す filter が 403 にする。
                .anyRequest()
                .authenticated())
        // API の認証・認可エラーも MVC と同じ Problem Details 変換へ集約する。
        // ponytail: 登録が 1 つのときは Spring Security が matcher を見ず全ての拒否に使うため、/logout の CSRF 失敗も同じ advice
        // を通る。
        // 2 つ目を足すと /logout は既定の handler（/error 経由の about:blank）に変わる。LogoutContractTest が固定する。
        .exceptionHandling(exceptions ->
            exceptions
                .defaultAuthenticationEntryPointFor(
                    (request, response, exception) ->
                        resolveOrSendError(
                            handlerExceptionResolver,
                            request,
                            response,
                            exception,
                            HttpStatus.UNAUTHORIZED),
                    apiRequests)
                .defaultAccessDeniedHandlerFor(apiAccessDenied, apiRequests))
        .headers(headers ->
            headers
                .referrerPolicy(
                    referrer -> referrer.policy(ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                .permissionsPolicyHeader(permissions ->
                    permissions.policy(
                        "camera=(), microphone=(), geolocation=(), payment=(), usb=()"))
                // Spring Security の既定は includeSubDomains を付ける。
                // 全 subdomain の HTTPS 化を確認するまで付けない（ADR-014）。
                .httpStrictTransportSecurity(
                    hsts -> hsts.maxAgeInSeconds(31_536_000).includeSubDomains(false))
                // ほかのオリジンのページが API の応答を読み込めないようにする（ADR-132）。
                .crossOriginResourcePolicy(
                    corp -> corp.policy(CrossOriginResourcePolicy.SAME_ORIGIN)))
        // 認証が要る要求は SPA の API だけで、SPA が 401 を受けて自分でログインへ遷移する。
        // 既定の要求の保存は Accept のない API の GET を保存し、ログインの後にその JSON へ戻すため、保存しない。
        .requestCache(cache -> cache.requestCache(new NullRequestCache()))
        // SPA が __Host-XSRF-TOKEN Cookie を読み、更新系リクエストの X-XSRF-TOKEN Header で送り返す。
        // spa() も repository を設定するため、その後で差し替える（逆の順では spa() が上書きする）。
        .csrf(csrf -> csrf.spa().csrfTokenRepository(csrfTokenRepository()))
        // 別のオリジンから来た更新系の要求は、CSRF のトークンを確かめる前に専用の type の 403 にする（ADR-136）。
        .addFilterBefore(
            new CrossOriginRequestFilter(apiRequests, apiAccessDenied), CsrfFilter.class)
        // 成功の handler は tenancy の TenantSecurityCustomizer が足す。
        .oauth2Login(oauth2 ->
            oauth2
                .authorizationEndpoint(authorization ->
                    authorization.authorizationRequestResolver(authorizationRequestResolver))
                .failureHandler(new LoginFailureHandler()))
        // アプリケーションセッションを破棄した後、IdP が対応していれば SSO セッションも終了する。
        // Spring Security の既定どおり POST /logout と CSRF トークンを要求する。
        .logout(logout ->
            logout
                .logoutSuccessHandler(logoutSuccessHandler)
                // セッションの Cookie は、無効にしたセッションを Spring Session が Secure 付きで消す。
                // deleteCookies は Secure を request.isSecure() で決め、HTTP では __Host- の削除が捨てられる。
                .invalidateHttpSession(true)
                .clearAuthentication(true));
    return http.build();
  }

  /**
   * 例外を MVC の Problem Details 変換へ渡し、どの resolver も扱わなかったときは WARN を残して {@code status} で sendError する。
   *
   * <p>sendError にするとコンテナが {@code /error} へ転送し、{@code ApiErrorController} が Problem Details
   * を返す。戻り値を捨てると何も書かれず、空の 200 が返る。 応答が commit 済みなら sendError は {@code IllegalStateException}
   * になるため、WARN だけを残して何も書かない。
   */
  /* package */ static void resolveOrSendError(
      final HandlerExceptionResolver resolver,
      final HttpServletRequest request,
      final HttpServletResponse response,
      final Exception exception,
      final HttpStatus status)
      throws IOException {
    if (resolver.resolveException(request, response, null, exception) != null) {
      return;
    }
    // advice が security の例外を扱わないのは実装の不備なので、通常経路の INFO と区別して WARN で残す。
    final boolean committed = response.isCommitted();
    log.atWarn()
        .setCause(exception)
        .addKeyValue("http.response.status_code", status.value())
        .log(
            committed
                ? "Unresolved API security exception after commit"
                : "Unresolved API security exception");
    if (!committed) {
      response.sendError(status.value());
    }
  }

  /**
   * セッションの期間の設定値。
   *
   * @param maxLifetime セッションを作ってから使える最長の期間。操作を続けても、この期間を過ぎたら再ログインを求める
   */
  /* package */ @ConfigurationProperties("app.session")
  @Validated
  record SessionLifetimeProperties(@NotNull @DurationMin(minutes = 1) Duration maxLifetime) {}

  /**
   * HTTP の要求の設定値。
   *
   * @param maxRequestBodySize {@code /api/**} の更新系の要求で受ける本文の最大の大きさ
   */
  /* package */ @ConfigurationProperties("app.http")
  @Validated
  record HttpProperties(@NotNull DataSize maxRequestBodySize) {
    HttpProperties {
      if (maxRequestBodySize != null && maxRequestBodySize.isNegative()) {
        throw new IllegalArgumentException("app.http.max-request-body-size must not be negative");
      }
    }
  }
}

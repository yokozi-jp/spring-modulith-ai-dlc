package com.example.demo.tenancy.presentation.security;

import com.example.demo.shared.security.AppUserPrincipal;
import com.example.demo.shared.security.TenantMismatchException;
import com.example.demo.shared.security.TenantNotSelectedException;
import com.example.demo.shared.tenancy.TenantContext;
import com.example.demo.shared.tenancy.TenantId;
import com.example.demo.tenancy.MembershipSummary;
import com.example.demo.tenancy.TenancyQueries;
import io.micrometer.common.KeyValue;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationTrustResolver;
import org.springframework.security.authentication.AuthenticationTrustResolverImpl;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextHolderStrategy;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.AndRequestMatcher;
import org.springframework.security.web.util.matcher.NegatedRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.filter.ServerHttpObservationFilter;

/**
 * セッションで選んだテナントの所属をリクエストのたびに引き直し、業務の API をテナントを選んだ後だけ通す。
 *
 * <p>所属が消えていれば、テナントの選択を外す。所属の役割が変わっていれば、所属の権限を作り直す。テナントを選ぶ前の利用者が業務の API を呼ぶと、{@link
 * TenantNotSelectedException} を投げる。所属の一覧、ログインした利用者、テナントを選ぶ API だけは、テナントを選ぶ前にも通す。
 *
 * <p>テナントを選んだ後のテナントの決まっている必要がある API は、要求が {@link TenantMismatchException#HEADER}
 * で申告した、画面が見ているテナントを、束縛するテナントと照合する。更新系の要求は header を必須にし、GET、HEAD、OPTIONS は header があるときだけ照合する。食い違えば
 * {@link TenantMismatchException} を投げ、束縛しない（ADR-153）。
 *
 * <p>照合を通ったリクエストは、残りの処理の間だけ、選んだテナントを {@link TenantContext} に束縛する。テナントはセッションの権限だけから取り、リクエストの
 * パスと本文から取らない。header は照合にだけ使い、その値を束縛にも下流にも渡さない。
 *
 * <p>{@link AppUserPrincipal} として認証したリクエストの利用者の ID と、束縛したテナントは、HTTP の受信の span の属性に入れる。MDC の利用者の ID
 * は {@link UserIdMdcFilter} が入れる。
 */
final class TenantSelectionFilter extends OncePerRequestFilter {

  /** 画面が見ているテナントの header を、付いているときだけ照合する HTTP メソッド。ほかのメソッドでは header を必須にする。 */
  private static final Set<String> SAFE_METHODS =
      Set.of(HttpMethod.GET.name(), HttpMethod.HEAD.name(), HttpMethod.OPTIONS.name());

  /** テナントが決まっている必要がある API。 */
  private static final RequestMatcher REQUIRES_TENANT;

  static {
    final PathPatternRequestMatcher.Builder paths = PathPatternRequestMatcher.withDefaults();
    REQUIRES_TENANT =
        new AndRequestMatcher(
            paths.matcher("/api/**"),
            new NegatedRequestMatcher(
                new OrRequestMatcher(
                    paths.matcher(HttpMethod.GET, TenancyPaths.MEMBERSHIPS),
                    paths.matcher(HttpMethod.GET, TenancyPaths.CURRENT_USER),
                    paths.matcher(HttpMethod.PUT, TenancyPaths.CURRENT_TENANT))));
  }

  /** 匿名の認証を見分ける。 */
  private final AuthenticationTrustResolver trustResolver = new AuthenticationTrustResolverImpl();

  /** このリクエストの認証を持つ。 */
  private final SecurityContextHolderStrategy holder =
      SecurityContextHolder.getContextHolderStrategy();

  /** 所属を引き直す参照。 */
  private final TenancyQueries tenancyQueries;

  /** セッションで選んだテナント。 */
  private final TenantSession tenantSession;

  /** 依存を受け取る。 */
  /* package */ TenantSelectionFilter(
      final TenancyQueries tenancyQueries, final TenantSession tenantSession) {
    super();
    this.tenancyQueries = tenancyQueries;
    this.tenantSession = tenantSession;
  }

  @Override
  protected void doFilterInternal(
      final HttpServletRequest request,
      final HttpServletResponse response,
      final FilterChain filterChain)
      throws ServletException, IOException {
    final @Nullable Authentication authentication = holder.getContext().getAuthentication();
    if (authentication == null || !trustResolver.isAuthenticated(authentication)) {
      filterChain.doFilter(request, response);
      return;
    }
    if (authentication.getPrincipal() instanceof AppUserPrincipal user) {
      addToServerSpan(request, UserIdMdcFilter.USER_ID_ATTRIBUTE_KEY, user.userId());
    }
    doFilterInSelectedTenant(authentication, request, response, filterChain);
  }

  /**
   * 選んだテナントの所属を引き直し、残っていれば、画面が見ているテナントと照合して束縛し、リクエストの残りの処理を呼ぶ。
   *
   * @throws TenantNotSelectedException テナントの決まっている必要がある API を、テナントを選ぶ前に呼んだ場合
   * @throws TenantMismatchException テナントの決まっている必要がある API の要求が、照合を通らない場合
   */
  private void doFilterInSelectedTenant(
      final Authentication authentication,
      final HttpServletRequest request,
      final HttpServletResponse response,
      final FilterChain filterChain)
      throws ServletException, IOException {
    final boolean requiresTenant = REQUIRES_TENANT.matches(request);
    final Optional<TenantId> tenantId = recheckedTenant(authentication, request, response);
    if (tenantId.isEmpty()) {
      if (requiresTenant) {
        throw new TenantNotSelectedException("tenant not selected");
      }
      filterChain.doFilter(request, response);
      return;
    }
    if (requiresTenant) {
      verifyExpectedTenant(request, tenantId.get());
    }
    addToServerSpan(request, TenantContext.ATTRIBUTE_KEY, tenantId.get().toString());
    doFilterInTenant(tenantId.get(), request, response, filterChain);
  }

  /** HTTP の受信の observation に、span の属性になる値を足す。 */
  private static void addToServerSpan(
      final HttpServletRequest request, final String key, final String value) {
    // 低い濃度の key value はメトリクスの tag にもなり、系列がテナントと利用者の数だけ増えるため、高い濃度にだけ入れる。
    ServerHttpObservationFilter.findObservationContext(request)
        .ifPresent(context -> context.addHighCardinalityKeyValue(KeyValue.of(key, value)));
  }

  /**
   * 認証したリクエストの、選んだテナントの所属を引き直して、残っているテナントを返す。選んでいないか所属が消えていれば空を返す。
   *
   * <p>引き直しは、所属が消えていればセッションの選択を外し、役割が変わっていれば権限を作り直す。
   */
  private Optional<TenantId> recheckedTenant(
      final Authentication authentication,
      final HttpServletRequest request,
      final HttpServletResponse response) {
    return TenantSession.selectedTenant(authentication)
        .flatMap(selected -> recheck(request, response, authentication, selected));
  }

  /**
   * 要求が申告した、画面が見ているテナントを、束縛するテナントと照合する。
   *
   * <p>header が 2 行以上、空、UUID でない、別のテナントのどれも、同じ拒否にする。値は大文字と小文字を区別せずに、UUID の正規の文字列と比べる。{@code
   * UUID.fromString} で読まないのは、36 文字でない値や符号の付いた値も UUID として読むためである。
   *
   * @throws TenantMismatchException 申告したテナントが {@code tenant} と違う場合と、更新系の要求に header がない場合
   */
  private static void verifyExpectedTenant(
      final HttpServletRequest request, final TenantId tenant) {
    final List<String> expected =
        Collections.list(request.getHeaders(TenantMismatchException.HEADER));
    if (expected.isEmpty() && SAFE_METHODS.contains(request.getMethod())) {
      return;
    }
    if (expected.size() != 1 || !tenant.toString().equalsIgnoreCase(expected.getFirst())) {
      throw new TenantMismatchException("expected tenant does not match the selected tenant");
    }
  }

  /** 選んだテナントを束縛して、リクエストの残りの処理を呼ぶ。束縛はリクエストの処理が終わると外れる。 */
  // ScopedValue の処理が投げられる検査例外は 1 種類だけなので、IOException は包んで同じメソッドの外で戻す。
  // 戻すのは包んだ IOException そのもので、スタックトレースは残る。
  @SuppressWarnings("PMD.PreserveStackTrace")
  private static void doFilterInTenant(
      final TenantId tenantId,
      final HttpServletRequest request,
      final HttpServletResponse response,
      final FilterChain filterChain)
      throws ServletException, IOException {
    try {
      TenantContext.<@Nullable Object, ServletException>call(
          tenantId,
          () -> {
            try {
              filterChain.doFilter(request, response);
            } catch (IOException exception) {
              throw new CarriedIOException(exception);
            }
            return null;
          });
    } catch (CarriedIOException carried) {
      throw carried.ioException;
    }
  }

  /** 選んだテナントの所属を引き直し、消えていれば選択を外し、役割が変わっていれば権限を作り直す。所属が残っていればそのテナントを返す。 */
  private Optional<TenantId> recheck(
      final HttpServletRequest request,
      final HttpServletResponse response,
      final Authentication authentication,
      final TenantMembershipAuthority tenant) {
    final Optional<MembershipSummary> membership =
        authentication.getPrincipal() instanceof AppUserPrincipal user
            ? tenancyQueries.membership(user.userId(), tenant.tenantId())
            : Optional.empty();
    if (membership.isEmpty()) {
      tenantSession.clear(request, response, authentication);
      return Optional.empty();
    }
    if (!membership.get().role().equals(tenant.role())) {
      tenantSession.update(request, response, authentication, membership.get());
    }
    return Optional.of(new TenantId(UUID.fromString(tenant.tenantId())));
  }

  /**
   * {@link TenantContext#call} の処理から {@link IOException} を出すための包み。下流が投げる {@link
   * java.io.UncheckedIOException} とは区別する。
   */
  private static final class CarriedIOException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    /** 包んだ例外。 */
    private final IOException ioException;

    /** 例外を包む。 */
    /* package */ CarriedIOException(final IOException ioException) {
      super(ioException);
      this.ioException = ioException;
    }
  }
}

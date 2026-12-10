package com.example.demo.tenancy.presentation.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.example.demo.shared.security.AppUserPrincipal;
import com.example.demo.shared.security.TenantMismatchException;
import com.example.demo.shared.tenancy.TenantContext;
import com.example.demo.shared.tenancy.TenantId;
import com.example.demo.tenancy.MembershipSummary;
import com.example.demo.tenancy.TenancyQueries;
import com.example.demo.tenancy.TenantMembersDetails;
import io.micrometer.common.KeyValue;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.slf4j.MDC;
import org.springframework.http.server.observation.ServerRequestObservationContext;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.ServerHttpObservationFilter;

/**
 * {@link TenantSelectionFilter}
 * が、選んだテナントを残りの処理の間だけ束縛し、下流の例外をそのまま戻すことと（ADR-105）、画面が申告したテナントを束縛の前に照合することを検証する（ADR-153）。
 */
class TenantSelectionFilterTest {

  /** 選ぶテナントの ID。 */
  private static final String TENANT = "5d2e8f4a-1b3c-4d6e-9f70-8a1b2c3d4e5f";

  /** リクエストの HTTP メソッド。 */
  private static final String GET = "GET";

  /** 選んだテナントと別のテナントの ID。 */
  private static final String OTHER_TENANT = "9a7b6c5d-4e3f-4a2b-8c1d-0e9f8a7b6c5d";

  /** テナントを選んでいる必要がある API のパス。 */
  private static final String LEDGERS = "/api/v1/ledgers";

  /** 認証した利用者の、アプリの利用者の ID。 */
  private static final String USER = "user-1";

  /** observation で利用者の ID を持つ項目の名前。 */
  private static final String USER_ID_KEY = "user.id";

  /** MDC と observation でテナントの ID を持つ項目の名前。 */
  private static final String TENANT_ID_KEY = "tenant.id";

  /** 選ぶテナントの役割。 */
  private static final String ROLE = "MEMBER";

  /** テナントの所属を、利用者の ID に関わらず返す参照。 */
  private final TenancyQueries tenancyQueries =
      new TenancyQueries() {
        @Override
        public List<MembershipSummary> memberships(final String userId) {
          return List.of(new MembershipSummary(TENANT, "tenant", ROLE));
        }

        @Override
        public Optional<MembershipSummary> membership(final String userId, final String tenantId) {
          return Optional.of(new MembershipSummary(TENANT, "tenant", ROLE));
        }

        @Override
        public Optional<TenantMembersDetails> findMembers(
            final String tenantId, final int page, final int limit) {
          return Optional.empty();
        }
      };

  /** 検査する filter。 */
  private final TenantSelectionFilter filter =
      new TenantSelectionFilter(new TenantSession(tenancyQueries));

  @BeforeEach
  void authenticateWithSelectedTenant() {
    final Authentication authentication =
        UsernamePasswordAuthenticationToken.authenticated(
                (AppUserPrincipal) () -> USER, "n/a", List.of())
            .toBuilder()
            .authorities(
                authorities -> authorities.add(new TenantMembershipAuthority(TENANT, ROLE)))
            .build();
    SecurityContextHolder.getContext().setAuthentication(authentication);
  }

  @AfterEach
  void clearAuthentication() {
    SecurityContextHolder.clearContext();
  }

  @Test
  @DisplayName("選んだテナントは、残りの処理の間だけ束縛され、終わると外れる")
  void bindsSelectedTenantOnlyWhileFilterChainRuns() throws IOException, ServletException {
    final List<TenantId> seen = new ArrayList<>();

    filter.doFilter(
        new MockHttpServletRequest(GET, LEDGERS),
        new MockHttpServletResponse(),
        (request, response) -> seen.add(TenantContext.current()));

    assertThat(seen).extracting(TenantId::toString).containsExactly(TENANT);
    assertThatThrownBy(TenantContext::current).isInstanceOf(IllegalStateException.class);
  }

  @Test
  @DisplayName("選んだテナントの残りの処理の間だけ、MDC にテナントの ID が入り、終わると消える")
  void putsTenantIntoMdcOnlyWhileFilterChainRuns() throws IOException, ServletException {
    final List<@Nullable String> seen = new ArrayList<>();

    doFilter((request, response) -> seen.add(MDC.get(TENANT_ID_KEY)));

    assertThat(seen).as("残りの処理の中の tenant.id").containsExactly(TENANT);
    assertThat(MDC.get(TENANT_ID_KEY)).as("filter を出た後の tenant.id").isNull();
  }

  @Test
  @DisplayName("利用者の ID と選んだテナントを、受信の observation の高い濃度の key value にだけ足す")
  void addsUserAndTenantToServerObservationAsHighCardinality()
      throws IOException, ServletException {
    final MockHttpServletRequest request = new MockHttpServletRequest(GET, LEDGERS);
    final MockHttpServletResponse response = new MockHttpServletResponse();
    final ServerRequestObservationContext context = observe(request, response);

    filter.doFilter(request, response, (chainRequest, chainResponse) -> {});

    assertThat(context.getHighCardinalityKeyValues())
        .containsExactlyInAnyOrder(
            KeyValue.of(USER_ID_KEY, USER), KeyValue.of(TENANT_ID_KEY, TENANT));
    assertThat(context.getLowCardinalityKeyValues()).as("メトリクスの tag になる key value").isEmpty();
  }

  @Test
  @DisplayName("認証していないリクエストは、MDC にテナントの ID を、受信の observation に利用者の ID とテナントの ID を入れない")
  void unauthenticatedRequestAddsNeitherUserNorTenant() throws IOException, ServletException {
    SecurityContextHolder.clearContext();
    final MockHttpServletRequest request = new MockHttpServletRequest(GET, LEDGERS);
    final MockHttpServletResponse response = new MockHttpServletResponse();
    final ServerRequestObservationContext context = observe(request, response);
    final List<@Nullable String> seen = new ArrayList<>();

    filter.doFilter(
        request, response, (chainRequest, chainResponse) -> seen.add(MDC.get(TENANT_ID_KEY)));

    assertThat(seen).as("残りの処理の中の tenant.id").containsExactly((String) null);
    assertThat(context.getHighCardinalityKeyValues()).as("受信の observation の key value").isEmpty();
  }

  @Test
  @DisplayName("利用者が AppUserPrincipal でない認証は、受信の observation に利用者の ID を入れない")
  void nonAppUserPrincipalAddsNoUserIdToServerObservation() throws IOException, ServletException {
    SecurityContextHolder.getContext()
        .setAuthentication(
            UsernamePasswordAuthenticationToken.authenticated(USER, "n/a", List.of()));
    final MockHttpServletRequest request = new MockHttpServletRequest(GET, "/api/v1/memberships");
    final MockHttpServletResponse response = new MockHttpServletResponse();
    final ServerRequestObservationContext context = observe(request, response);

    filter.doFilter(request, response, (chainRequest, chainResponse) -> {});

    assertThat(context.getHighCardinalityKeyValues()).as("受信の observation の key value").isEmpty();
  }

  @Test
  @DisplayName("下流が投げた IOException は、そのまま戻る")
  void ioExceptionFromChainIsRethrownAsIs() {
    final IOException failure = new IOException("broken pipe");

    assertThatThrownBy(() ->
            doFilter((request, response) -> {
              throw failure;
            }))
        .isSameAs(failure);
  }

  @Test
  @DisplayName("下流が投げた UncheckedIOException は、IOException に変えず、そのまま戻る")
  void uncheckedIoExceptionFromChainIsRethrownAsIs() {
    final UncheckedIOException failure = new UncheckedIOException(new IOException("broken pipe"));

    assertThatThrownBy(() ->
            doFilter((request, response) -> {
              throw failure;
            }))
        .isSameAs(failure);
  }

  @ParameterizedTest(name = "{0} {1}")
  @MethodSource("mismatchedExpectedTenants")
  @DisplayName("申告したテナントが選んだテナントと違う、空、UUID でない、2 行以上、または更新系の要求に header がないとき、拒否して残りの処理を呼ばず、束縛しない")
  void mismatchedExpectedTenantIsRejectedBeforeBinding(
      final String method, final List<String> expected) {
    final MockHttpServletRequest request = new MockHttpServletRequest(method, LEDGERS);
    expected.forEach(value -> request.addHeader(TenantMismatchException.HEADER, value));
    final List<TenantId> seen = new ArrayList<>();

    assertThatThrownBy(() ->
            filter.doFilter(
                request,
                new MockHttpServletResponse(),
                (chainRequest, chainResponse) -> seen.add(TenantContext.current())))
        .isInstanceOf(TenantMismatchException.class);

    assertThat(seen).as("残りの処理で束縛したテナント").isEmpty();
    assertThat(MDC.get(TENANT_ID_KEY)).as("拒否した後の tenant.id").isNull();
  }

  private static Stream<Arguments> mismatchedExpectedTenants() {
    return Stream.of(
        Arguments.of("POST", List.of()),
        Arguments.of("DELETE", List.of()),
        Arguments.of("POST", List.of(OTHER_TENANT)),
        Arguments.of(GET, List.of(OTHER_TENANT)),
        Arguments.of("POST", List.of("")),
        Arguments.of(GET, List.of("")),
        Arguments.of("POST", List.of("not-a-uuid")),
        Arguments.of("POST", List.of(TENANT, TENANT)),
        Arguments.of("POST", List.of(TENANT + "," + TENANT)));
  }

  @ParameterizedTest(name = "{0} {1}")
  @MethodSource("acceptedExpectedTenants")
  @DisplayName(
      "申告したテナントが選んだテナントと大文字と小文字を除いて同じとき、または読み取りに header がないとき、束縛するのは認証の権限のテナントで、header の値ではない")
  void matchingExpectedTenantBindsTheAuthorityTenant(
      final String method, final List<String> expected) throws IOException, ServletException {
    final MockHttpServletRequest request = new MockHttpServletRequest(method, LEDGERS);
    expected.forEach(value -> request.addHeader(TenantMismatchException.HEADER, value));
    final List<String> seen = new ArrayList<>();

    filter.doFilter(
        request,
        new MockHttpServletResponse(),
        (chainRequest, chainResponse) -> seen.add(TenantContext.current().toString()));

    assertThat(seen).as("残りの処理で束縛したテナント").containsExactly(TENANT);
  }

  private static Stream<Arguments> acceptedExpectedTenants() {
    final String upperCase = TENANT.toUpperCase(Locale.ROOT);
    return Stream.of(
        Arguments.of(GET, List.of()),
        Arguments.of("HEAD", List.of()),
        Arguments.of("OPTIONS", List.of()),
        Arguments.of(GET, List.of(TENANT)),
        Arguments.of("POST", List.of(TENANT)),
        Arguments.of("POST", List.of(upperCase)),
        Arguments.of("DELETE", List.of(upperCase)));
  }

  @Test
  @DisplayName("古い画面のタブからも選び直せるよう、テナントを選ぶ API は申告したテナントを照合しない")
  void tenantSelectionIsNotVerified() throws IOException, ServletException {
    final MockHttpServletRequest request =
        new MockHttpServletRequest("PUT", "/api/v1/current-tenant");
    request.addHeader(TenantMismatchException.HEADER, OTHER_TENANT);
    final List<String> seen = new ArrayList<>();

    filter.doFilter(
        request,
        new MockHttpServletResponse(),
        (chainRequest, chainResponse) -> seen.add(TenantContext.current().toString()));

    assertThat(seen).as("残りの処理で束縛したテナント").containsExactly(TENANT);
  }

  /** リクエストに、受信の observation を持たせて返す。 */
  private static ServerRequestObservationContext observe(
      final MockHttpServletRequest request, final MockHttpServletResponse response) {
    final ServerRequestObservationContext context =
        new ServerRequestObservationContext(request, response);
    request.setAttribute(
        ServerHttpObservationFilter.CURRENT_OBSERVATION_CONTEXT_ATTRIBUTE, context);
    return context;
  }

  private void doFilter(final FilterChain chain) throws IOException, ServletException {
    filter.doFilter(new MockHttpServletRequest(GET, LEDGERS), new MockHttpServletResponse(), chain);
  }
}

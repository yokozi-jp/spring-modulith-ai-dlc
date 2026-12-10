package com.example.demo.tenancy.presentation.security;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.shared.security.AppUserPrincipal;
import com.example.demo.shared.tenancy.TenantId;
import com.example.demo.tenancy.MembershipSummary;
import com.example.demo.tenancy.TenancyQueries;
import com.example.demo.tenancy.TenantMembersDetails;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;

/**
 * {@link TenantSession} が、所属を引いてテナントを選び、リクエストごとに引き直し、所属の変化を認証に反映することを、{@link TenancyQueries} の fake
 * と Servlet のモックだけで検証する。
 */
class TenantSessionTest {

  /** 認証した利用者の、アプリの利用者の ID。 */
  private static final String USER = "user-1";

  /** 最初に選ぶテナントの ID。 */
  private static final String TRADING = "5d2e8f4a-1b3c-4d6e-9f70-8a1b2c3d4e5f";

  /** 選び直すテナントの ID。 */
  private static final String GOODS = "9a7b6c5d-4e3f-4a2b-8c1d-0e9f8a7b6c5d";

  /** 所属のない利用者が選ぼうとするテナントの ID。 */
  private static final String STRANGER = "11111111-1111-4111-8111-111111111111";

  /** 役割の値。 */
  private static final String MEMBER = "MEMBER";

  /** 役割の値。 */
  private static final String ADMIN = "ADMIN";

  /** 所属を差し替えられる参照。 */
  private final FakeTenancyQueries tenancyQueries = new FakeTenancyQueries();

  /** 検査する対象。 */
  private final TenantSession session = new TenantSession(tenancyQueries);

  /** リクエスト。セッションを持つ。 */
  private final MockHttpServletRequest request = new MockHttpServletRequest();

  /** 応答。 */
  private final MockHttpServletResponse response = new MockHttpServletResponse();

  @AfterEach
  void clearAuthentication() {
    SecurityContextHolder.clearContext();
  }

  @Test
  @DisplayName("所属のないテナントは選べず、認証もセッションの ID も変わらない")
  void tenantWithoutMembershipIsNotSelected() {
    final Authentication signedIn = signedIn();
    final String sessionId = request.getSession(true).getId();

    final boolean selected = session.select(request, response, signedIn, STRANGER);

    assertThat(selected).isFalse();
    assertThat(savedContext()).isNull();
    assertThat(request.getSession().getId()).isEqualTo(sessionId);
  }

  @Test
  @DisplayName("最初の選択で、セッションの ID を作り直し、選んだテナントの権限を足す")
  void firstSelectionChangesSessionIdAndAddsAuthority() {
    tenancyQueries.add(USER, TRADING, MEMBER);
    final String before = request.getSession(true).getId();

    final boolean selected = session.select(request, response, signedIn(), TRADING);

    assertThat(selected).isTrue();
    assertThat(request.getSession().getId()).isNotEqualTo(before);
    assertThat(authoritiesOf(saved()))
        .containsExactly(new TenantMembershipAuthority(TRADING, MEMBER));
  }

  @Test
  @DisplayName("選び直しでは、セッションの ID を変えず、前のテナントの権限を新しい 1 つに置き換える")
  void reselectionKeepsSessionIdAndReplacesAuthority() {
    tenancyQueries.add(USER, TRADING, MEMBER);
    tenancyQueries.add(USER, GOODS, ADMIN);
    request.getSession(true);
    session.select(request, response, signedIn(), TRADING);
    final String afterFirst = request.getSession().getId();

    session.select(request, response, saved(), GOODS);

    assertThat(request.getSession().getId()).isEqualTo(afterFirst);
    assertThat(authoritiesOf(saved())).containsExactly(new TenantMembershipAuthority(GOODS, ADMIN));
  }

  @Test
  @DisplayName("テナントを選んでいなければ、引き直しは空を返し、何も保存しない")
  void refreshWithoutSelectionIsEmpty() {
    final Optional<TenantId> tenant = session.refreshSelection(request, response, signedIn());

    assertThat(tenant).isEmpty();
    assertThat(savedContext()).isNull();
  }

  @Test
  @DisplayName("所属が残っていて役割が同じなら、テナントを返し、認証を書き換えない")
  void refreshKeepsAuthorityWhenMembershipIsUnchanged() {
    tenancyQueries.add(USER, TRADING, MEMBER);

    final Optional<TenantId> tenant =
        session.refreshSelection(request, response, selected(TRADING, MEMBER));

    assertThat(tenant).contains(new TenantId(UUID.fromString(TRADING)));
    assertThat(savedContext()).isNull();
  }

  @Test
  @DisplayName("所属が消えていれば、選択を外して空を返す")
  void refreshClearsSelectionWhenMembershipIsRemoved() {
    final String sessionId = request.getSession(true).getId();
    final Optional<TenantId> tenant =
        session.refreshSelection(request, response, selected(TRADING, MEMBER));

    assertThat(tenant).isEmpty();
    assertThat(authoritiesOf(saved())).isEmpty();
    assertThat(request.getSession().getId()).isEqualTo(sessionId);
  }

  @Test
  @DisplayName("役割が変わっていれば、新しい役割で権限を作り直し、セッションの ID を変えない")
  void refreshRebuildsAuthorityWhenRoleChanged() {
    tenancyQueries.add(USER, TRADING, ADMIN);
    final String sessionId = request.getSession(true).getId();

    final Optional<TenantId> tenant =
        session.refreshSelection(request, response, selected(TRADING, MEMBER));

    assertThat(tenant).contains(new TenantId(UUID.fromString(TRADING)));
    assertThat(authoritiesOf(saved()))
        .containsExactly(new TenantMembershipAuthority(TRADING, ADMIN));
    assertThat(request.getSession().getId()).isEqualTo(sessionId);
  }

  @Test
  @DisplayName("アプリの利用者の principal でない認証は、所属を確かめられないので、選択を外す")
  void refreshClearsSelectionOfNonAppUser() {
    tenancyQueries.add(USER, TRADING, MEMBER);
    final Authentication foreign =
        UsernamePasswordAuthenticationToken.authenticated("someone", "n/a", List.of()).toBuilder()
            .authorities(
                authorities -> authorities.add(new TenantMembershipAuthority(TRADING, MEMBER)))
            .build();

    final Optional<TenantId> tenant = session.refreshSelection(request, response, foreign);

    assertThat(tenant).isEmpty();
    assertThat(authoritiesOf(saved())).isEmpty();
  }

  @Test
  @DisplayName("ログインの後、所属が 1 つだけならそのテナントを選ぶ")
  void soleMembershipIsSelectedAfterLogin() {
    tenancyQueries.add(USER, TRADING, MEMBER);
    request.getSession(true);

    session.selectSoleTenant(request, response, signedIn());

    assertThat(authoritiesOf(saved()))
        .containsExactly(new TenantMembershipAuthority(TRADING, MEMBER));
  }

  @Test
  @DisplayName("ログインの後、所属がなければ選ばない")
  void noMembershipIsNotSelectedAfterLogin() {
    session.selectSoleTenant(request, response, signedIn());

    assertThat(savedContext()).isNull();
  }

  @Test
  @DisplayName("ログインの後、所属が 2 つ以上なら選ばない")
  void severalMembershipsAreNotSelectedAfterLogin() {
    tenancyQueries.add(USER, TRADING, MEMBER);
    tenancyQueries.add(USER, GOODS, MEMBER);

    session.selectSoleTenant(request, response, signedIn());

    assertThat(savedContext()).isNull();
  }

  private static Authentication signedIn() {
    return UsernamePasswordAuthenticationToken.authenticated(
        (AppUserPrincipal) () -> USER, "n/a", List.of());
  }

  private static Authentication selected(final String tenantId, final String role) {
    return signedIn().toBuilder()
        .authorities(authorities -> authorities.add(new TenantMembershipAuthority(tenantId, role)))
        .build();
  }

  private Authentication saved() {
    final SecurityContext context = savedContext();
    assertThat(context).as("セッションに保存された認証").isNotNull();
    return context.getAuthentication();
  }

  private @Nullable SecurityContext savedContext() {
    final MockHttpSession httpSession = (MockHttpSession) request.getSession(false);
    return httpSession == null
        ? null
        : (SecurityContext)
            httpSession.getAttribute(
                HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
  }

  private static List<TenantMembershipAuthority> authoritiesOf(
      final Authentication authentication) {
    return authentication.getAuthorities().stream()
        .filter(TenantMembershipAuthority.class::isInstance)
        .map(TenantMembershipAuthority.class::cast)
        .toList();
  }

  /** 利用者ごとの所属を覚え、あとから足せる {@link TenancyQueries}。 */
  private static final class FakeTenancyQueries implements TenancyQueries {

    /** 利用者の ID と所属の組。 */
    private final List<Entry> entries = new ArrayList<>();

    /* package */ void add(final String userId, final String tenantId, final String role) {
      entries.add(new Entry(userId, new MembershipSummary(tenantId, "tenant", role)));
    }

    @Override
    public List<MembershipSummary> memberships(final String userId) {
      return entries.stream()
          .filter(entry -> entry.userId().equals(userId))
          .map(Entry::membership)
          .toList();
    }

    @Override
    public Optional<MembershipSummary> membership(final String userId, final String tenantId) {
      return memberships(userId).stream()
          .filter(membership -> membership.tenantId().equals(tenantId))
          .findFirst();
    }

    @Override
    public Optional<TenantMembersDetails> findMembers(
        final String tenantId, final int page, final int limit) {
      return Optional.empty();
    }

    /** 利用者の ID と所属。 */
    private record Entry(String userId, MembershipSummary membership) {}
  }
}

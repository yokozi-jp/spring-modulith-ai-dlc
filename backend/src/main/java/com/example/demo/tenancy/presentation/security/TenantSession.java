package com.example.demo.tenancy.presentation.security;

import com.example.demo.shared.security.AppUserPrincipal;
import com.example.demo.shared.tenancy.TenantId;
import com.example.demo.tenancy.MembershipSummary;
import com.example.demo.tenancy.TenancyQueries;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextHolderStrategy;
import org.springframework.security.web.context.DelegatingSecurityContextRepository;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.RequestAttributeSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.stereotype.Component;

/**
 * セッションで選んだテナントを、選び、引き直し、外す。
 *
 * <p>所属は {@link TenancyQueries} で引く。
 */
@Component
public class TenantSession {

  /** 選ばずにそのテナントへ入る、所属の数。 */
  private static final int SOLE_MEMBERSHIP = 1;

  /**
   * Spring Security の既定と同じく、リクエストの属性とセッションに認証を保存する。
   *
   * <p>chain の repository は {@code HttpSecurity} の build で作られ、{@code TenantSecurityCustomizer}
   * が呼ばれる時点ではまだないため、同じ構成をここで作る。
   */
  private final SecurityContextRepository securityContextRepository =
      new DelegatingSecurityContextRepository(
          new RequestAttributeSecurityContextRepository(),
          new HttpSessionSecurityContextRepository());

  /** このリクエストの認証を持つ。 */
  private final SecurityContextHolderStrategy holder =
      SecurityContextHolder.getContextHolderStrategy();

  /** 利用者の所属を引く参照。 */
  private final TenancyQueries tenancyQueries;

  /** 依存を受け取る。 */
  public TenantSession(final TenancyQueries tenancyQueries) {
    this.tenancyQueries = tenancyQueries;
  }

  /**
   * ログインした利用者が所属するテナントを選ぶ。所属がなければ何も変えず、false を返す。
   *
   * <p>前に選んだテナントの権限を、選んだテナントの所属の権限に置き換えた認証をセッションに保存する。
   *
   * <p>テナントを選んでいない状態からの選択でだけ、保存の前にセッションの ID を作り直す。選び直しでは作り直さない。他のタブで処理中の要求が終わってセッションを保存すると、作り直す前の
   * ID を書き戻し、作り直した ID の Cookie が 401 になるためである（ADR-153）。
   *
   * @param authentication ログインした利用者の認証。アプリの利用者の principal でなければ、所属を確かめられず false を返す
   * @param tenantId 選ぶテナントの ID
   * @return 所属があって選んだとき true
   */
  public boolean select(
      final HttpServletRequest request,
      final HttpServletResponse response,
      final Authentication authentication,
      final String tenantId) {
    final Optional<MembershipSummary> membership =
        userIdOf(authentication).flatMap(userId -> tenancyQueries.membership(userId, tenantId));
    membership.ifPresent(selected -> select(request, response, authentication, selected));
    return membership.isPresent();
  }

  /** ログインの後、所属が 1 つだけならそのテナントを選ぶ。所属がないか 2 つ以上なら選ばない。 */
  /* package */ void selectSoleTenant(
      final HttpServletRequest request,
      final HttpServletResponse response,
      final Authentication authentication) {
    final List<MembershipSummary> memberships =
        userIdOf(authentication).map(tenancyQueries::memberships).orElse(List.of());
    if (memberships.size() == SOLE_MEMBERSHIP) {
      select(request, response, authentication, memberships.getFirst());
    }
  }

  /**
   * 選んだテナントの所属を引き直し、残っていればそのテナントを返す。選んでいないか所属が消えていれば空を返す。
   *
   * <p>所属が消えていれば選択を外し、役割が変わっていれば権限を作り直してセッションに保存する。作り直してもセッションの ID は変えない。
   */
  /* package */ Optional<TenantId> refreshSelection(
      final HttpServletRequest request,
      final HttpServletResponse response,
      final Authentication authentication) {
    return TenantMembershipAuthority.selectedIn(authentication)
        .flatMap(selected -> refresh(request, response, authentication, selected));
  }

  private void select(
      final HttpServletRequest request,
      final HttpServletResponse response,
      final Authentication authentication,
      final MembershipSummary membership) {
    if (TenantMembershipAuthority.selectedIn(authentication).isEmpty()) {
      request.changeSessionId();
    }
    save(request, response, TenantMembershipAuthority.of(membership).replacing(authentication));
  }

  private Optional<TenantId> refresh(
      final HttpServletRequest request,
      final HttpServletResponse response,
      final Authentication authentication,
      final TenantMembershipAuthority selected) {
    final Optional<MembershipSummary> membership =
        userIdOf(authentication)
            .flatMap(userId -> tenancyQueries.membership(userId, selected.tenantId()));
    if (membership.isEmpty()) {
      save(request, response, TenantMembershipAuthority.removedFrom(authentication));
      return Optional.empty();
    }
    if (!membership.get().role().equals(selected.role())) {
      save(
          request,
          response,
          TenantMembershipAuthority.of(membership.get()).replacing(authentication));
    }
    return Optional.of(new TenantId(UUID.fromString(selected.tenantId())));
  }

  private static Optional<String> userIdOf(final Authentication authentication) {
    return authentication.getPrincipal() instanceof AppUserPrincipal user
        ? Optional.of(user.userId())
        : Optional.empty();
  }

  private void save(
      final HttpServletRequest request,
      final HttpServletResponse response,
      final Authentication authentication) {
    final SecurityContext context = holder.createEmptyContext();
    context.setAuthentication(authentication);
    holder.setContext(context);
    securityContextRepository.saveContext(context, request, response);
  }
}

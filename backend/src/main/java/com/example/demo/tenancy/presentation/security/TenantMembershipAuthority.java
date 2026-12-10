package com.example.demo.tenancy.presentation.security;

import com.example.demo.tenancy.MembershipSummary;
import java.io.Serial;
import java.util.Optional;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;

/**
 * テナントを選んだ認証だけが持つ、選んだテナントと、その所属の役割の権限。
 *
 * <p>テナントを選んだかどうかは、認証がこの権限を持つかどうかだけで表す。権限の名前は役割から {@code ROLE_ADMIN} か {@code ROLE_MEMBER} にする。
 *
 * @param tenantId 選んだテナントの ID
 * @param role 所属の役割のコード値（ADMIN か MEMBER）
 */
public record TenantMembershipAuthority(String tenantId, String role) implements GrantedAuthority {

  @Serial private static final long serialVersionUID = 1L;

  @Override
  public String getAuthority() {
    return "ROLE_" + role;
  }

  /** 所属から、その所属のテナントを選んだ権限を作る。 */
  /* package */ static TenantMembershipAuthority of(final MembershipSummary membership) {
    return new TenantMembershipAuthority(membership.tenantId(), membership.role());
  }

  /** 認証が持つ、選んだテナントの権限を返す。テナントを選んでいなければ空を返す。 */
  /* package */ static Optional<TenantMembershipAuthority> selectedIn(
      final Authentication authentication) {
    return authentication.getAuthorities().stream()
        .filter(TenantMembershipAuthority.class::isInstance)
        .map(TenantMembershipAuthority.class::cast)
        .findFirst();
  }

  /** 認証から、選んだテナントの権限を外した認証を返す。 */
  /* package */ static Authentication removedFrom(final Authentication authentication) {
    return authentication.toBuilder()
        .authorities(
            authorities -> authorities.removeIf(TenantMembershipAuthority.class::isInstance))
        .build();
  }

  /** 認証の選んだテナントの権限を、この 1 つに置き換えた認証を返す。 */
  /* package */ Authentication replacing(final Authentication authentication) {
    return removedFrom(authentication).toBuilder()
        .authorities(authorities -> authorities.add(this))
        .build();
  }
}

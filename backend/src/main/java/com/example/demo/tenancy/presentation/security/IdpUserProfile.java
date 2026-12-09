package com.example.demo.tenancy.presentation.security;

import com.example.demo.shared.security.AppUserPrincipal;
import org.jspecify.annotations.Nullable;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;

/**
 * ログインした利用者の、IdP の claim から読んだ表示用の名前とメールアドレス。
 *
 * <p>正は IdP にあり、アプリは保存しない。値はログインの時点の claim で、IdP で変えてもログインし直すまで変わらない。IdP
 * が送る値なので、画面の表示だけに使い、認可、本人の確認、共通カラムの {@code *_by} に使わない。
 *
 * @param name 名前。{@code name} の claim、なければ {@code preferred_username} の claim
 * @param email メールアドレス。{@code email} の claim
 */
public record IdpUserProfile(@Nullable String name, @Nullable String email) {

  /** 利用者の claim から作る。OIDC でログインしていない利用者は、どちらも null にする。 */
  public static IdpUserProfile of(final AppUserPrincipal user) {
    if (!(user instanceof OidcUser oidcUser)) {
      return new IdpUserProfile(null, null);
    }
    final @Nullable String fullName = oidcUser.getFullName();
    return new IdpUserProfile(
        fullName != null ? fullName : oidcUser.getPreferredUsername(), oidcUser.getEmail());
  }
}

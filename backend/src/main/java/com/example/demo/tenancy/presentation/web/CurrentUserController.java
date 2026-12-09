package com.example.demo.tenancy.presentation.web;

import com.example.demo.shared.security.AppUserPrincipal;
import com.example.demo.tenancy.presentation.security.TenancyPaths;
import com.example.demo.tenancy.presentation.web.response.CurrentUserResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** ログインした利用者の HTTP API。 */
@RestController
@RequestMapping(path = TenancyPaths.CURRENT_USER, version = "1")
@Tag(name = "tenancy", description = "テナントと所属の API")
class CurrentUserController {

  /**
   * ログインした利用者の ID と、IdP の claim の名前とメールアドレスを返す。
   *
   * <p>テナントを選ぶ前にも呼べる。名前とメールアドレスはログインの時点の値で、表示だけに使う。メールアドレスは確認済みとは限らない。宛先や照合に使わない。
   *
   * @param user ログインした利用者
   * @param idpUser 同じ利用者の、IdP の claim
   * @return ログインした利用者
   */
  @Operation(operationId = "findCurrentUser")
  @GetMapping
  /* package */ CurrentUserResponse details(
      @AuthenticationPrincipal(errorOnInvalidType = true) final AppUserPrincipal user,
      @AuthenticationPrincipal(errorOnInvalidType = true) final OidcUser idpUser) {
    return new CurrentUserResponse(
        UUID.fromString(user.userId()),
        Stream.of(idpUser.getFullName(), idpUser.getPreferredUsername())
            .filter(StringUtils::hasText)
            .findFirst()
            .orElse(null),
        idpUser.getEmail());
  }
}

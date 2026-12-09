package com.example.demo.tenancy.presentation.web;

import com.example.demo.shared.security.AppUserPrincipal;
import com.example.demo.tenancy.presentation.security.IdpUserProfile;
import com.example.demo.tenancy.presentation.security.TenancyPaths;
import com.example.demo.tenancy.presentation.web.response.CurrentUserResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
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
   * <p>テナントを選ぶ前にも呼べる。名前とメールアドレスはログインの時点の値で、表示だけに使う。
   *
   * @param user ログインした利用者
   * @return ログインした利用者
   */
  @Operation(operationId = "findCurrentUser")
  @GetMapping
  /* package */ CurrentUserResponse details(
      @AuthenticationPrincipal(errorOnInvalidType = true) final AppUserPrincipal user) {
    final IdpUserProfile profile = IdpUserProfile.of(user);
    return new CurrentUserResponse(UUID.fromString(user.userId()), profile.name(), profile.email());
  }
}

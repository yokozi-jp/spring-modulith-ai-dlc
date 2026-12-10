package com.example.demo.tenancy.presentation.security;

import com.example.demo.shared.security.AppUserPrincipal;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.security.web.authentication.SimpleUrlAuthenticationSuccessHandler;

/**
 * ログインの後、所属が 1 つだけならそのテナントを選んでから、{@code /} へ戻す。
 *
 * <p>所属がないか 2 つ以上なら選ばない。SPA が、所属を待つ画面かテナントを選ぶ画面を出す。chain は要求を保存しない（{@code
 * NullRequestCache}）ので、バックエンドは常に {@code /} へ戻す。元の画面へは、SPA が保存した戻り先を {@code /} で読んで移す。
 */
final class TenantSelectionSuccessHandler implements AuthenticationSuccessHandler {

  /** {@code /} へ戻す。 */
  private final AuthenticationSuccessHandler redirect =
      new SimpleUrlAuthenticationSuccessHandler("/");

  /** セッションで選んだテナント。 */
  private final TenantSession tenantSession;

  /** 依存を受け取る。 */
  /* package */ TenantSelectionSuccessHandler(final TenantSession tenantSession) {
    this.tenantSession = tenantSession;
  }

  @Override
  public void onAuthenticationSuccess(
      final HttpServletRequest request,
      final HttpServletResponse response,
      final Authentication authentication)
      throws IOException, ServletException {
    if (authentication.getPrincipal() instanceof AppUserPrincipal user) {
      tenantSession.selectSoleTenant(request, response, authentication, user.userId());
    }
    redirect.onAuthenticationSuccess(request, response, authentication);
  }
}

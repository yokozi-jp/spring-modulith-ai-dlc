package com.example.demo.tenancy.presentation.web;

import com.example.demo.shared.idempotency.IdempotencyKey;
import com.example.demo.shared.paging.PageLinks;
import com.example.demo.shared.paging.Paging;
import com.example.demo.shared.tenancy.TenantContext;
import com.example.demo.tenancy.TenancyQueries;
import com.example.demo.tenancy.application.ChangeMemberRoleCommandHandler;
import com.example.demo.tenancy.application.RemoveMemberCommandHandler;
import com.example.demo.tenancy.presentation.security.TenancyPaths;
import com.example.demo.tenancy.presentation.web.request.ChangeMemberRoleRequest;
import com.example.demo.tenancy.presentation.web.request.RemoveMemberRequest;
import com.example.demo.tenancy.presentation.web.response.TenantMembersDetailsResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * セッションで選んだテナントの所属の HTTP API。テナントの管理者だけが呼べる。
 *
 * <p>対象のテナントは、リクエストの値ではなく、セッションで選んだテナントから取る。管理者のロールの判定は {@code TenantSecurityCustomizer} が行う。
 */
@RestController
@RequestMapping(path = TenancyPaths.CURRENT_TENANT_MEMBERS, version = "1")
@Tag(name = "tenancy", description = "テナントと所属の API")
class CurrentTenantMemberController {

  /** 選んだテナントの所属の参照。 */
  private final TenancyQueries tenancyQueries;

  /** 所属の役割を変える CommandHandler。 */
  private final ChangeMemberRoleCommandHandler changeMemberRole;

  /** 所属を外す CommandHandler。 */
  private final RemoveMemberCommandHandler removeMember;

  /** 依存を受け取る。 */
  /* package */ CurrentTenantMemberController(
      final TenancyQueries tenancyQueries,
      final ChangeMemberRoleCommandHandler changeMemberRole,
      final RemoveMemberCommandHandler removeMember) {
    this.tenancyQueries = tenancyQueries;
    this.changeMemberRole = changeMemberRole;
    this.removeMember = removeMember;
  }

  /**
   * 選んだテナントに所属している利用者の一覧を、ページに分けて返す。
   *
   * <p>所属した順に items で包み、全件の数を totalItems で返す。lockNo は変更の操作で送り返す。管理者以外には 403 を返す。前後のページがあるときは、Link
   * ヘッダーで first、prev、next、last の URL も返す。
   *
   * @param request {@code Link} の URL を作る元の要求
   * @param page 読むページの番号。1 から数える。最後のページより後ろは、空の items を返す
   * @param limit 1 ページの件数
   * @return 所属の一覧の 1 ページ
   */
  @Operation(operationId = "listTenantMembers")
  @ApiResponse(
      responseCode = "200",
      headers =
          @Header(
              name = HttpHeaders.LINK,
              description =
                  "ほかのページの URL（RFC 8288）。rel は first、prev、next、last。該当するものだけ付き、page が 1 で 1 ページに収まる一覧では付かない",
              schema = @Schema(type = "string")))
  @GetMapping
  /* package */ ResponseEntity<TenantMembersDetailsResponse> search(
      final HttpServletRequest request,
      @RequestParam(defaultValue = Paging.DEFAULT_PAGE) @Min(1) final int page,
      @RequestParam(defaultValue = Paging.DEFAULT_LIMIT) @Min(1) @Max(Paging.MAX_LIMIT) final int limit) {
    final String tenantId = TenantContext.current().toString();
    // TenantSelectionFilter が所属を確かめた後なので、選んだテナントは必ずある。なければ実装の不備として 500 にする。
    final TenantMembersDetailsResponse body =
        tenancyQueries
            .findMembers(tenantId, page, limit)
            .map(TenantMembersDetailsResponse::from)
            .orElseThrow(
                () -> new IllegalStateException("selected tenant not found: tenantId=" + tenantId));
    final ResponseEntity.BodyBuilder response = ResponseEntity.ok();
    PageLinks.header(
            request.getRequestURI(),
            request.getQueryString(),
            new Paging(page, limit),
            body.totalItems())
        .ifPresent(link -> response.header(HttpHeaders.LINK, link));
    return response.body(body);
  }

  /**
   * 所属している利用者の役割を変える。
   *
   * <p>変更は、その利用者の次のリクエストから効く。管理者以外には 403、最後の管理者を下げると 422 を返す。
   *
   * @param userId 役割を変える利用者の ID
   * @param idempotencyKey 役割の変更の操作ごとにクライアントが採番したキー
   * @param request 新しい役割と、画面が読んだテナントのロック番号
   * @return 本文のない 204 の応答
   */
  @Operation(operationId = "changeTenantMemberRole")
  @ApiResponse(responseCode = "204")
  @ApiResponse(responseCode = "404", ref = "#/components/responses/NotFoundProblem")
  @ApiResponse(responseCode = "409", ref = "#/components/responses/ConflictProblem")
  @ApiResponse(responseCode = "422", ref = "#/components/responses/UnprocessableContentProblem")
  @PutMapping("/{userId}")
  /* package */ ResponseEntity<Void> changeRole(
      @PathVariable final UUID userId,
      final IdempotencyKey idempotencyKey,
      @Valid @RequestBody final ChangeMemberRoleRequest request) {
    changeMemberRole.handle(request.toCommand(userId, idempotencyKey));
    return ResponseEntity.noContent().build();
  }

  /**
   * 所属している利用者を外す。
   *
   * <p>外した利用者は、次のリクエストから業務の API を呼べない。管理者以外には 403、最後の管理者を外すと 422 を返す。
   *
   * @param userId 所属を外す利用者の ID
   * @param idempotencyKey 所属の取り外しの操作ごとにクライアントが採番したキー
   * @param lockNo 画面が読んだテナントのロック番号
   * @return 本文のない 204 の応答
   */
  @Operation(operationId = "removeTenantMember")
  @ApiResponse(responseCode = "204")
  @ApiResponse(responseCode = "404", ref = "#/components/responses/NotFoundProblem")
  @ApiResponse(responseCode = "409", ref = "#/components/responses/ConflictProblem")
  @ApiResponse(responseCode = "422", ref = "#/components/responses/UnprocessableContentProblem")
  @DeleteMapping("/{userId}")
  /* package */ ResponseEntity<Void> remove(
      @PathVariable final UUID userId,
      final IdempotencyKey idempotencyKey,
      @RequestParam @Min(1) final long lockNo) {
    removeMember.handle(new RemoveMemberRequest(lockNo).toCommand(userId, idempotencyKey));
    return ResponseEntity.noContent().build();
  }
}

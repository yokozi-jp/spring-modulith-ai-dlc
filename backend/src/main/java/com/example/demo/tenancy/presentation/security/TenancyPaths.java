package com.example.demo.tenancy.presentation.security;

/** Controller の mapping とセキュリティの規則が共に使う、tenancy の HTTP API のパス。 */
public final class TenancyPaths {

  /** 選んだテナントのパス。 */
  public static final String CURRENT_TENANT = "/api/v{version}/current-tenant";

  /** 選んだテナントのメンバーのパス。 */
  public static final String CURRENT_TENANT_MEMBERS = "/api/v{version}/current-tenant/members";

  /** 利用者の所属のパス。 */
  public static final String MEMBERSHIPS = "/api/v{version}/memberships";

  private TenancyPaths() {}
}

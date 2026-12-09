package com.example.demo.tenancy.presentation.security;

/** Controller の mapping とセキュリティの規則が共に使う、tenancy の HTTP API のパス。 */
// パスの定数だけを置くクラスで、振る舞いを移す先がない。DataClass は public の定数を公開の属性として数える。
@SuppressWarnings("PMD.DataClass")
public final class TenancyPaths {

  /** 選んだテナントのパス。 */
  public static final String CURRENT_TENANT = "/api/v{version}/current-tenant";

  /** 選んだテナントのメンバーのパス。 */
  public static final String CURRENT_TENANT_MEMBERS = "/api/v{version}/current-tenant/members";

  /** 利用者の所属のパス。 */
  public static final String MEMBERSHIPS = "/api/v{version}/memberships";

  /** ログインした利用者のパス。 */
  public static final String CURRENT_USER = "/api/v{version}/current-user";

  private TenancyPaths() {}
}

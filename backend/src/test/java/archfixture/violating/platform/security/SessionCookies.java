package archfixture.violating.platform.security;

/** 違反：packagesHoldOnlyTheirRoles（platform の役割の名前でない public の型を platform.security に置く）。 */
public final class SessionCookies {

  private SessionCookies() {}

  /** セッションの Cookie の名前を返す。 */
  public static String name() {
    return "SESSION";
  }
}

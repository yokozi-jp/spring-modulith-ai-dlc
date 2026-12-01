package archfixture.violating.platform.web;

/** 違反：packagesHoldOnlyTheirRoles（platform の役割の名前でない public の型を platform.web に置く）。 */
public final class LocaleCookies {

  private LocaleCookies() {}

  /** ロケールの Cookie の名前を返す。 */
  public static String name() {
    return "LOCALE";
  }
}

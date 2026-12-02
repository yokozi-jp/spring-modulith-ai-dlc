package archfixture.violating.platform.web;

/**
 * 違反：packagesHoldOnlyTheirRoles（platform.web に置ける {@code LocaleSupport} 以外の {@code *Support} を置く）。
 */
public final class CookieSupport {

  private CookieSupport() {}

  /** ロケールの Cookie の名前を返す。 */
  public static String name() {
    return "LOCALE";
  }
}

package archfixture.violating.ordering.presentation.security;

import archfixture.violating.ordering.presentation.web.OrderPaths;

/**
 * 違反：packagesHoldOnlyTheirRoles（補助の名前の *Helper を presentation.security に置く）と
 * modulePackagesAreFreeOfCycles（presentation.web の {@link OrderPaths} と互いに依存する）。
 */
public final class OrderSessionHelper {

  private OrderSessionHelper() {}

  /** ログインの API のパスを返す。 */
  public static String signInPath() {
    return "/login";
  }

  /** パスがログインを求める注文の API かを返す。 */
  public static boolean protects(final String path) {
    return path.startsWith(OrderPaths.orders());
  }
}

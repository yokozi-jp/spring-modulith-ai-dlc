package archfixture.violating.ordering.presentation.web;

import archfixture.violating.ordering.presentation.security.OrderSessionHelper;

/**
 * 違反：packagesHoldOnlyTheirRoles（Controller でない public の型を presentation.web に置く）と
 * modulePackagesAreFreeOfCycles（presentation.security の {@link OrderSessionHelper} と互いに依存する）。
 */
public final class OrderPaths {

  private OrderPaths() {}

  /** 注文の API のパスを返す。 */
  public static String orders() {
    return "/api/v1/orders";
  }

  /** ログインした利用者だけが使う注文の API のパスを返す。 */
  public static String signedInOrders() {
    return OrderSessionHelper.signInPath() + orders();
  }
}

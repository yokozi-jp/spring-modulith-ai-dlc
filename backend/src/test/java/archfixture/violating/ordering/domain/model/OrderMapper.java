package archfixture.violating.ordering.domain.model;

/** 違反：packagesHoldOnlyTheirRoles（変換の名前の *Mapper を domain.model に置く）。 */
public final class OrderMapper {

  private OrderMapper() {}

  /** 注文の ID を文字列にする。 */
  public static String toText(final OrderId orderId) {
    return orderId.toString();
  }
}

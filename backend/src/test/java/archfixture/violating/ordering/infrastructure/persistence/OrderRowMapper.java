package archfixture.violating.ordering.infrastructure.persistence;

/** 違反：packagesHoldOnlyTheirRoles（Jooq*Repository でない public の型を infrastructure.persistence に置く）。 */
public final class OrderRowMapper {

  private OrderRowMapper() {}

  /** 注文 ID の列の値を返す。 */
  public static String orderId(final String column) {
    return column.trim();
  }
}

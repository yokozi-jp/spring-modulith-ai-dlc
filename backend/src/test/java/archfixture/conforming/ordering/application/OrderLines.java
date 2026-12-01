package archfixture.conforming.ordering.application;

import java.util.List;

/** 規約どおり：package-private で Bean でない補助の型は、application の役割の名前でなくてよい。 */
final class OrderLines {

  private OrderLines() {}

  /** 重複を除いた商品 ID を、最初に現れた順で返す。 */
  /* package */ static List<String> distinct(final List<String> productIds) {
    return productIds.stream().distinct().toList();
  }
}

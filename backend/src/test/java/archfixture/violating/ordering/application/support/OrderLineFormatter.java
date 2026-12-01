package archfixture.violating.ordering.application.support;

/** 違反：classesResideInKnownPackages（一覧の application の下に、補助のパッケージを作って package-private の型を置く）。 */
final class OrderLineFormatter {

  private OrderLineFormatter() {}

  /** 注文の明細を表示用の文字列にする。 */
  /* package */ static String format(final String productId, final int quantity) {
    return productId + " x " + quantity;
  }
}

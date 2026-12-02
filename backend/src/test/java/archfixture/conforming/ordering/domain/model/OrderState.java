package archfixture.conforming.ordering.domain.model;

/** 注文の状態（ADR-147）。受付で作り、取消にする。 */
public sealed interface OrderState {

  /** 注文の状態の種類。定数の名前を DB の状態の列の値と API の状態の文字列に使う。 */
  enum Kind {
    /** 受付。 */
    PLACED,
    /** 取消。 */
    CANCELLED
  }

  /** 受付。 */
  record Placed() implements OrderState {}

  /** 取消。 */
  record Cancelled() implements OrderState {}

  /** 状態の種類を返す。Repository の実装と QueryService だけが呼ぶ。 */
  default Kind kind() {
    return switch (this) {
      case Placed _ -> Kind.PLACED;
      case Cancelled _ -> Kind.CANCELLED;
    };
  }
}

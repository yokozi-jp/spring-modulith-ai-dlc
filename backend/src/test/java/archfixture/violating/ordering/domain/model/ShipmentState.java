package archfixture.violating.ordering.domain.model;

/** 違反フィクスチャが kind() を呼ぶ出荷の状態。これ自体は規約どおり（ADR-147）。 */
public sealed interface ShipmentState {

  /** 出荷の状態の種類。 */
  enum Kind {
    /** 出荷待ち。 */
    PENDING,
    /** 出荷済み。 */
    SHIPPED
  }

  /** 出荷待ち。 */
  record Pending() implements ShipmentState {}

  /** 出荷済み。 */
  record Shipped() implements ShipmentState {}

  /** 状態の種類を返す。 */
  default Kind kind() {
    return switch (this) {
      case Pending _ -> Kind.PENDING;
      case Shipped _ -> Kind.SHIPPED;
    };
  }
}

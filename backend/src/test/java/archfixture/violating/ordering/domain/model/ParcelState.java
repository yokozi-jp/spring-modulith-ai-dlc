package archfixture.violating.ordering.domain.model;

/** 違反：stateRecordsDeclareNoMethods（状態の record が、状態による判定のメソッドを持つ）。 */
public sealed interface ParcelState {

  /** 小包の状態の種類。 */
  enum Kind {
    /** 輸送中。 */
    IN_TRANSIT,
    /** 配達済み。 */
    DELIVERED
  }

  /**
   * 輸送中。
   *
   * @param trackingCode 追跡番号。空なら追跡できない
   */
  record InTransit(String trackingCode) implements ParcelState {

    /** 違反：追跡できるかの判定を、集約ルートの状態の switch でなく record に置く。 */
    public boolean isTracked() {
      return !trackingCode.isBlank();
    }
  }

  /** 配達済み。 */
  record Delivered() implements ParcelState {}

  /** 状態の種類を返す。 */
  default Kind kind() {
    return switch (this) {
      case InTransit _ -> Kind.IN_TRANSIT;
      case Delivered _ -> Kind.DELIVERED;
    };
  }
}

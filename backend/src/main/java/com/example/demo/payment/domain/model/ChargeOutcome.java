package com.example.demo.payment.domain.model;

/**
 * 決済代行への請求の、業務の状態に記録する結果。決済記録の状態になる（ADR-147）。
 *
 * <p>一時障害と資格情報の不備は結果にせず、外部システムの実装が例外を投げる（ADR-072）。
 */
public sealed interface ChargeOutcome {

  /**
   * 請求の結果の種類。定数の名前を DB の状態の列の値と API の状態の文字列に使う。
   *
   * <p>再投入で回復できる失敗は、決済記録を作らずイベント出版の FAILED に残すため、ここに含めない。
   */
  enum Kind {
    /** 決済代行が請求を受け付けた。 */
    PAID,
    /** 決済代行がカードの拒否や限度額の超過で請求を拒否した。 */
    DECLINED,
    /** 契約の不備（401、403、429 以外の 4xx、または契約に合わない応答）で請求が失敗した。同じ要求を再投入しても回復しない。 */
    FAILED
  }

  /** 決済代行が受け付けた請求。 */
  record Paid(GatewayPaymentCode gatewayPaymentCode) implements ChargeOutcome {}

  /** 決済代行が拒否した請求。 */
  record Declined(GatewayPaymentCode gatewayPaymentCode) implements ChargeOutcome {}

  /** 契約の不備（契約に合わない応答を含む）で失敗した請求。決済代行の識別子を持たない。 */
  record Failed() implements ChargeOutcome {}

  /** 決済代行が受け付けた請求。 */
  static ChargeOutcome paid(final GatewayPaymentCode gatewayPaymentCode) {
    return new Paid(gatewayPaymentCode);
  }

  /** 決済代行が拒否した請求。 */
  static ChargeOutcome declined(final GatewayPaymentCode gatewayPaymentCode) {
    return new Declined(gatewayPaymentCode);
  }

  /** 契約の不備で失敗した請求。 */
  static ChargeOutcome failed() {
    return new Failed();
  }

  /** 請求の結果の種類を返す。Repository の実装と QueryService だけが呼ぶ。 */
  default Kind kind() {
    return switch (this) {
      case Paid _ -> Kind.PAID;
      case Declined _ -> Kind.DECLINED;
      case Failed _ -> Kind.FAILED;
    };
  }
}

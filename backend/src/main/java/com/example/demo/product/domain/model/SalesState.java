package com.example.demo.product.domain.model;

/** 商品の販売の状態（ADR-147）。 */
public sealed interface SalesState {

  /** 販売の状態の種類。定数の名前を DB の状態の列の値と API の状態の文字列に使う。 */
  enum Kind {
    /** 販売中。 */
    ON_SALE,
    /** 販売終了。 */
    DISCONTINUED
  }

  /** 販売中。 */
  record OnSale() implements SalesState {}

  /** 販売終了。 */
  record Discontinued() implements SalesState {}

  /** 販売の状態の種類を返す。Repository の実装と QueryService だけが呼ぶ。 */
  default Kind kind() {
    return switch (this) {
      case OnSale _ -> Kind.ON_SALE;
      case Discontinued _ -> Kind.DISCONTINUED;
    };
  }
}

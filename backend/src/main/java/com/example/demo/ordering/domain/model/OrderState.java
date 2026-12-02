package com.example.demo.ordering.domain.model;

/** 注文の状態（ADR-147）。下書きで作り、確定か取消にする。 */
public sealed interface OrderState {

  /** 注文の状態の種類。定数の名前を DB の状態の列の値と API の状態の文字列に使う。 */
  enum Kind {
    /** 下書き。 */
    DRAFT,
    /** 確定。 */
    CONFIRMED,
    /** 取消。 */
    CANCELLED
  }

  /** 下書き。明細を変更でき、確定と取消ができる。 */
  record Draft() implements OrderState {}

  /** 確定。 */
  record Confirmed() implements OrderState {}

  /** 取消。 */
  record Cancelled() implements OrderState {}

  /** 状態の種類を返す。Repository の実装と QueryService だけが呼ぶ。 */
  default Kind kind() {
    return switch (this) {
      case Draft _ -> Kind.DRAFT;
      case Confirmed _ -> Kind.CONFIRMED;
      case Cancelled _ -> Kind.CANCELLED;
    };
  }
}

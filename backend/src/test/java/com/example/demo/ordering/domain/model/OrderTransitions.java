package com.example.demo.ordering.domain.model;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.function.Consumer;

/** テストが、下書きの注文を公開の操作で状態の種類まで進める補助。 */
public final class OrderTransitions {

  private OrderTransitions() {}

  /** 下書きの注文を、確定か取消で状態の種類まで進める。状態を足すと、ここがコンパイルで止まる（ADR-147）。 */
  public static void reach(final Order draft, final OrderState.Kind kind) {
    final Consumer<Order> step =
        switch (kind) {
          case DRAFT -> unchanged -> {};
          case CONFIRMED -> Order::confirm;
          case CANCELLED -> Order::cancel;
        };
    step.accept(draft);
    assertThat(draft.state().kind()).as("orderId=%s の前提の状態", draft.id().value()).isEqualTo(kind);
  }
}

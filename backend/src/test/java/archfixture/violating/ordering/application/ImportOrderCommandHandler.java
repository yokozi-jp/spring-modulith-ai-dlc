package archfixture.violating.ordering.application;

import archfixture.violating.ordering.domain.model.Order;
import archfixture.violating.ordering.domain.model.OrderId;
import java.util.function.BiFunction;

/** 違反：aggregateRestoreIsCalledOnlyByRepositories（CommandHandler が restore で集約を作る）。 */
public class ImportOrderCommandHandler {

  /** 違反：restore を呼んで、版を 1 に戻した注文を作る。 */
  /* package */ Order reset(final Order order) {
    return Order.restore(order.id(), 1L);
  }

  /** 違反：restore のメソッド参照で注文を作る関数を返す。 */
  /* package */ BiFunction<OrderId, Long, Order> restorer() {
    return Order::restore;
  }
}

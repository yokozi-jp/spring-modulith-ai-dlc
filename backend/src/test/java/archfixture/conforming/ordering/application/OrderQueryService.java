package archfixture.conforming.ordering.application;

import archfixture.conforming.ordering.OrderDetails;
import archfixture.conforming.ordering.OrderQueries;
import archfixture.conforming.ordering.OrderSearchCriteria;
import archfixture.conforming.ordering.OrderSummary;
import archfixture.conforming.ordering.domain.model.CustomerId;
import archfixture.conforming.ordering.domain.model.Order;
import archfixture.conforming.ordering.domain.model.OrderId;
import archfixture.conforming.ordering.domain.model.OrderRepository;
import archfixture.conforming.shared.idempotency.IdempotencyKey;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 注文の読み取り窓口を実装する。 */
@Service
class OrderQueryService implements OrderQueries {

  /** 注文を取り出す Repository。 */
  private final OrderRepository orderRepository;

  /** 注文を取り出す Repository を受け取る。 */
  /* package */ OrderQueryService(final OrderRepository orderRepository) {
    this.orderRepository = orderRepository;
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<OrderDetails> findDetails(final String orderId) {
    final IdempotencyKey key = new IdempotencyKey(orderId);
    return orderRepository
        .findById(new OrderId(UUID.fromString(orderId)))
        .map(order -> new OrderDetails(key.value(), List.of()));
  }

  @Override
  @Transactional(readOnly = true)
  public List<OrderSummary> search(final OrderSearchCriteria criteria) {
    final Summaries summaries = new Summaries();
    return orderRepository.findByCustomer(new CustomerId(criteria.customerId())).stream()
        .map(summaries::summaryOf)
        .toList();
  }

  /** 注文を一覧の行にする。入れ子のクラスからの kind() も、QueryService からの呼び出しとして通ることを確かめる。 */
  private static final class Summaries {

    /* package */ OrderSummary summaryOf(final Order order) {
      return new OrderSummary(order.id().value().toString(), order.state().kind().name());
    }
  }
}

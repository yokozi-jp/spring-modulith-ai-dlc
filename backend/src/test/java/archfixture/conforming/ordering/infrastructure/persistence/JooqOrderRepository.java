package archfixture.conforming.ordering.infrastructure.persistence;

import archfixture.conforming.ordering.domain.model.CustomerId;
import archfixture.conforming.ordering.domain.model.Order;
import archfixture.conforming.ordering.domain.model.OrderId;
import archfixture.conforming.ordering.domain.model.OrderRepository;
import archfixture.conforming.ordering.domain.model.OrderState;
import archfixture.conforming.shared.persistence.TableWriter;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Repository;

/**
 * 注文の Repository の実装。フィクスチャなので jOOQ の代わりに Map へ行を保存する。
 *
 * <p>フィクスチャなので ID の採番は仮の実装である。
 *
 * <p>INSERT と UPDATE は shared の TableWriter で書く。状態は {@code kind()} の名前を列に書き、列の値から {@code Kind} の
 * switch で record を作って {@code Order.restore} に渡す（ADR-147）。
 */
@Repository
class JooqOrderRepository implements OrderRepository {

  /** 保存した注文の行。 */
  private final Map<OrderId, OrderRow> rows = new ConcurrentHashMap<>();

  /** 保存した注文の書き込みの結果。 */
  private final Map<OrderId, String> writeResults = new ConcurrentHashMap<>();

  /** 業務テーブルの INSERT と UPDATE の入口。 */
  private final TableWriter tableWriter;

  /** shared の入口を受け取る。 */
  /* package */ JooqOrderRepository(final TableWriter tableWriter) {
    this.tableWriter = tableWriter;
  }

  @Override
  public OrderId nextId() {
    return new OrderId(UUID.randomUUID());
  }

  @Override
  public Optional<Order> findById(final OrderId id) {
    return Optional.ofNullable(rows.get(id)).map(JooqOrderRepository::restore);
  }

  @Override
  public List<Order> findByCustomer(final CustomerId customerId) {
    return rows.values().stream()
        .filter(row -> row.customerId().equals(customerId))
        .map(JooqOrderRepository::restore)
        .toList();
  }

  @Override
  public long countUnshippedByCustomer(final CustomerId customerId) {
    return rows.values().stream()
        .filter(row -> row.customerId().equals(customerId))
        .filter(row -> OrderState.Kind.PLACED.name().equals(row.status()))
        .count();
  }

  @Override
  public void add(final Order order) {
    rows.put(order.id(), toRow(order));
    writeResults.put(order.id(), tableWriter.insert("orders"));
  }

  @Override
  public void update(final Order order) {
    writeResults.put(order.id(), tableWriter.update("orders", order));
    rows.put(order.id(), toRow(order));
  }

  /** 注文の行から、状態の列の値を record に戻して集約を作る。 */
  private static Order restore(final OrderRow row) {
    final OrderState state =
        switch (OrderState.Kind.valueOf(row.status())) {
          case PLACED -> new OrderState.Placed();
          case CANCELLED -> new OrderState.Cancelled();
        };
    return Order.restore(row.id(), row.customerId(), row.placedAt(), state, row.lockNo());
  }

  /** 注文を行にする。状態は {@code kind()} の名前を列の値にする。 */
  private static OrderRow toRow(final Order order) {
    return new OrderRow(
        order.id(),
        order.customerId(),
        order.placedAt(),
        order.state().kind().name(),
        order.lockNo());
  }

  /** 注文のテーブルの 1 行。状態は {@code Kind} の名前で持つ。 */
  private record OrderRow(
      OrderId id, CustomerId customerId, Instant placedAt, String status, long lockNo) {}
}

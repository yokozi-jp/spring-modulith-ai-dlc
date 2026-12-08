package com.example.demo.ordering.infrastructure.persistence;

import com.example.demo.ordering.domain.model.Order;
import com.example.demo.ordering.domain.model.OrderId;
import com.example.demo.ordering.domain.model.OrderLine;
import com.example.demo.ordering.domain.model.OrderState;
import com.example.demo.ordering.domain.model.ProductOffer;
import com.example.demo.ordering.domain.model.Quantity;
import com.example.demo.shared.persistence.CommonColumns;
import com.example.demo.shared.persistence.TableWriter;
import com.example.demo.shared.persistence.TestCommonColumns;
import com.example.demo.testkit.SeedValues;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.jooq.DSLContext;

/**
 * 開発用の代表データ（#114）の注文 C01〜C06 を入れる。DRAFT 2 件、CONFIRMED 3 件、CANCELLED 1 件にする。
 *
 * <p>CONFIRMED は、決済済み（C03）、決済代行が拒否した決済（C05）、決済記録の無い再投入待ち（C06）の 3 つの状態に使う（#167）。
 */
public final class OrderSeeds {

  /** シーダーが書く {@code *_pgm_cd}。 */
  private static final String PGM_CD = "ordering.SeedLocalData";

  /** 注文が使う商品の数（先頭の P01〜P04）。 */
  private static final int OFFER_COUNT = 4;

  private OrderSeeds() {}

  /**
   * 注文を入れ、決済記録を付ける CONFIRMED の C03 と C05 を返す。
   *
   * @param offers P01 から順に並べた販売中の商品。先頭の 4 件を使う
   * @param values 注文 ID を客先注文番号（SEED-C01〜SEED-C06）から決める
   * @param base {@code ordered_at} の基準。C01〜C06 は 6〜1 時間前にする
   */
  public static Confirmed insert(
      final DSLContext dsl,
      final List<ProductOffer> offers,
      final SeedValues values,
      final Instant base) {
    if (offers.size() < OFFER_COUNT || !offers.stream().allMatch(ProductOffer::onSale)) {
      throw new IllegalArgumentException(
          "offers must be at least 4 products on sale: size=" + offers.size());
    }
    final ProductOffer p01 = offers.get(0);
    final ProductOffer p02 = offers.get(1);
    final ProductOffer p03 = offers.get(2);
    final ProductOffer p04 = offers.get(3);
    final List<Order> orders = new ArrayList<>();
    TestCommonColumns.runAs(
        PGM_CD,
        () -> {
          orders.add(add(dsl, values, base, 1, new OrderState.Draft(), line(p01, 1), line(p02, 2)));
          orders.add(add(dsl, values, base, 2, new OrderState.Draft(), line(p03, 1)));
          orders.add(
              add(dsl, values, base, 3, new OrderState.Confirmed(), line(p01, 2), line(p04, 1)));
          orders.add(add(dsl, values, base, 4, new OrderState.Cancelled(), line(p02, 1)));
          orders.add(add(dsl, values, base, 5, new OrderState.Confirmed(), line(p03, 2)));
          orders.add(
              add(dsl, values, base, 6, new OrderState.Confirmed(), line(p04, 1), line(p03, 1)));
        });
    return new Confirmed(orders.get(2), orders.get(4));
  }

  private static Order add(
      final DSLContext dsl,
      final SeedValues values,
      final Instant base,
      final int number,
      final OrderState state,
      final Line... lines) {
    final List<OrderLine> orderLines = new ArrayList<>();
    for (int i = 0; i < lines.length; i++) {
      final Line line = lines[i];
      orderLines.add(
          new OrderLine(
              i + 1,
              line.offer().productId(),
              new Quantity(line.quantity()),
              line.offer().unitPrice()));
    }
    final Instant orderedAt = base.minus(Duration.ofHours(7L - number));
    final String code = "SEED-C0" + number;
    final Order order =
        Order.restore(new OrderId(values.id(code)), code, state, orderLines, orderedAt, 1L);
    // JooqOrderRepository は CommonColumns の Clock から時刻を取るので、注文ごとに作る。
    final CommonColumns commonColumns = TestCommonColumns.at(orderedAt);
    new JooqOrderRepository(dsl, new TableWriter(dsl, commonColumns)).add(order);
    return order;
  }

  private static Line line(final ProductOffer offer, final int quantity) {
    return new Line(offer, quantity);
  }

  /**
   * 決済記録を付ける CONFIRMED の注文。
   *
   * @param paid 決済済みにする C03
   * @param declined 決済代行が拒否した決済にする C05
   */
  public record Confirmed(Order paid, Order declined) {}

  /** 明細の商品と数量。 */
  private record Line(ProductOffer offer, int quantity) {}
}

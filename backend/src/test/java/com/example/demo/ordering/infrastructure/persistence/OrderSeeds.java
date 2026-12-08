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
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.jooq.DSLContext;

/**
 * 開発用の代表データ（#114）の注文を入れる。注文を足すときは {@link #SPECS} に 1 行足す。
 *
 * <p>注文 ID は客先注文番号から決まるので、足しても、ほかの注文の ID は変わらない。C01〜C06 の状態は、検証スキル（verify-demo）が読む。 DRAFT が C01 と
 * C02、CONFIRMED が C03 と C05 と C06、CANCELLED が C04 である。 CONFIRMED
 * は、決済済み（C03）、決済代行が拒否した決済（C05）、決済記録の無い再投入待ち（C06）の 3 つの状態に使う（#167）。
 */
public final class OrderSeeds {

  /** シーダーが書く {@code *_pgm_cd}。 */
  private static final String PGM_CD = "ordering.SeedLocalData";

  /** 入れる注文。 */
  private static final List<Spec> SPECS =
      List.of(
          new Spec(
              "SEED-C01",
              new OrderState.Draft(),
              6,
              List.of(new Line("SEED-P01", 1), new Line("SEED-P02", 2))),
          new Spec("SEED-C02", new OrderState.Draft(), 5, List.of(new Line("SEED-P03", 1))),
          new Spec(
              "SEED-C03",
              new OrderState.Confirmed(),
              4,
              List.of(new Line("SEED-P01", 2), new Line("SEED-P04", 1))),
          new Spec("SEED-C04", new OrderState.Cancelled(), 3, List.of(new Line("SEED-P02", 1))),
          new Spec("SEED-C05", new OrderState.Confirmed(), 2, List.of(new Line("SEED-P03", 2))),
          new Spec(
              "SEED-C06",
              new OrderState.Confirmed(),
              1,
              List.of(new Line("SEED-P04", 1), new Line("SEED-P03", 1))));

  private OrderSeeds() {}

  /**
   * 入れる注文。
   *
   * @param customerOrderCode 客先注文番号。テナントの中で、ほかの表の行のキーと重ならない値にする
   * @param state 注文の状態
   * @param beforeBase {@code ordered_at} を、基準の時刻の何時間前にするか
   * @param lines 明細
   */
  private record Spec(
      String customerOrderCode, OrderState state, long beforeBase, List<Line> lines) {}

  /**
   * 明細。
   *
   * @param productCode 商品コード。販売中の商品から引く
   * @param quantity 数量
   */
  private record Line(String productCode, int quantity) {}

  /**
   * 注文を入れ、客先注文番号から引ける形で、{@link #SPECS} の順に返す。
   *
   * @param offers 商品コードから引く、販売中の商品
   * @param values 注文 ID を客先注文番号から決める
   * @param base {@code ordered_at} の基準
   */
  public static Map<String, Order> insert(
      final DSLContext dsl,
      final Map<String, ProductOffer> offers,
      final SeedValues values,
      final Instant base) {
    final Map<String, Order> orders = new LinkedHashMap<>();
    TestCommonColumns.runAs(
        PGM_CD,
        () ->
            SPECS.forEach(spec ->
                orders.put(spec.customerOrderCode(), add(dsl, offers, values, base, spec))));
    return orders;
  }

  private static Order add(
      final DSLContext dsl,
      final Map<String, ProductOffer> offers,
      final SeedValues values,
      final Instant base,
      final Spec spec) {
    final List<OrderLine> orderLines = new ArrayList<>();
    for (final Line line : spec.lines()) {
      final ProductOffer offer = offers.get(line.productCode());
      if (offer == null) {
        throw new IllegalArgumentException(
            spec.customerOrderCode() + " の明細の商品が販売中でない: " + line.productCode());
      }
      orderLines.add(
          new OrderLine(
              orderLines.size() + 1,
              offer.productId(),
              new Quantity(line.quantity()),
              offer.unitPrice()));
    }
    final Instant orderedAt = base.minus(Duration.ofHours(spec.beforeBase()));
    final Order order =
        Order.restore(
            new OrderId(values.id(spec.customerOrderCode())),
            spec.customerOrderCode(),
            spec.state(),
            orderLines,
            orderedAt,
            1L);
    // JooqOrderRepository は CommonColumns の Clock から時刻を取るので、注文ごとに作る。
    final CommonColumns commonColumns = TestCommonColumns.at(orderedAt);
    new JooqOrderRepository(dsl, new TableWriter(dsl, commonColumns)).add(order);
    return order;
  }
}

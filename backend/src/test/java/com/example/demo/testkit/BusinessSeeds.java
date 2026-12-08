package com.example.demo.testkit;

import com.example.demo.ordering.domain.model.Money;
import com.example.demo.ordering.domain.model.Order;
import com.example.demo.ordering.domain.model.ProductId;
import com.example.demo.ordering.domain.model.ProductOffer;
import com.example.demo.ordering.infrastructure.persistence.OrderSeeds;
import com.example.demo.payment.infrastructure.persistence.PaymentSeeds;
import com.example.demo.product.ProductSeeds;
import com.example.demo.shared.tenancy.TenantId;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.jooq.DSLContext;

/**
 * 1 つのテナントの業務テーブルに、開発用の代表データ（#114）の商品、注文、明細、決済を、そのテナントを設定したモジュールのロールで入れる（ADR-107）。
 *
 * <p>開発用のシーダー（{@code LocalDataSeeder}）だけが呼ぶ。テストは、このデータの値と件数に頼らず、必要な行を自分で入れる。値と ID は {@link
 * SeedValues} が、行のキーから決める。
 */
public final class BusinessSeeds {

  /** 決済記録を入れる注文。ここにない CONFIRMED の注文は、決済記録の無い再投入待ちになる。 */
  private static final List<Payment> PAYMENTS =
      List.of(new Payment("SEED-C03", false), new Payment("SEED-C05", true));

  private BusinessSeeds() {}

  /**
   * 決済記録を入れる注文。
   *
   * @param customerOrderCode 客先注文番号。CONFIRMED の注文にする
   * @param declined true なら決済代行が拒否した決済、false なら受け付けた決済にする
   */
  private record Payment(String customerOrderCode, boolean declined) {}

  /**
   * テナントに代表データを入れる。
   *
   * @param dsl jOOQ のコンテキスト
   * @param tenant 行を入れるテナント
   * @param base 注文の時刻の基準。商品はその 1 日前、決済は注文の 1 分後に入れる
   */
  public static void insert(final DSLContext dsl, final TenantId tenant, final Instant base) {
    final SeedValues values = new SeedValues(tenant);
    final Map<String, ProductOffer> offers = new LinkedHashMap<>();
    AsModule.call(
            dsl,
            "product",
            tenant,
            tx -> ProductSeeds.insert(tx, values, base.minus(Duration.ofDays(1))))
        .stream()
        .filter(ProductSeeds.Seeded::onSale)
        .forEach(s ->
            offers.put(
                s.productCode(),
                new ProductOffer(
                    new ProductId(s.publicId()), new Money(s.unitPrice()), s.onSale())));
    final Map<String, Order> orders =
        AsModule.call(dsl, "ordering", tenant, tx -> OrderSeeds.insert(tx, offers, values, base));
    AsModule.run(
        dsl,
        "payment",
        tenant,
        tx -> PAYMENTS.forEach(payment -> insertPayment(tx, values, orders, payment)));
  }

  /** 注文の合計金額で、注文の 1 分後に決済記録を入れる。決済の ID は客先注文番号から決める。 */
  private static void insertPayment(
      final DSLContext dsl,
      final SeedValues values,
      final Map<String, Order> orders,
      final Payment payment) {
    final Order order = orders.get(payment.customerOrderCode());
    if (order == null) {
      throw new IllegalArgumentException("決済の注文がない: " + payment.customerOrderCode());
    }
    PaymentSeeds.insert(
        dsl,
        values.id(payment.customerOrderCode() + "/payment"),
        order.id().value(),
        order.total().amount(),
        payment.declined(),
        order.orderedAt().plus(Duration.ofMinutes(1)));
  }
}

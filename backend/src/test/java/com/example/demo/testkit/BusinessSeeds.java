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
import java.util.List;
import org.jooq.DSLContext;

/**
 * 1 つのテナントの業務テーブルに、開発用の代表データ（#114）の商品、注文、明細、決済を、そのテナントを設定したモジュールのロールで入れる（ADR-107）。
 *
 * <p>開発用のシーダー（{@code LocalDataSeeder}）だけが呼ぶ。テストは、このデータの値と件数に頼らず、必要な行を自分で入れる。値と ID は {@link
 * SeedValues} が、行のキーから決める。
 */
public final class BusinessSeeds {

  private BusinessSeeds() {}

  /**
   * テナントに代表データを入れる。
   *
   * @param dsl jOOQ のコンテキスト
   * @param tenant 行を入れるテナント
   * @param base 注文の時刻。商品はその 1 日前、決済は注文の 1 分後に入れる
   */
  public static void insert(final DSLContext dsl, final TenantId tenant, final Instant base) {
    final SeedValues values = SeedValues.of(tenant);
    final List<ProductOffer> offers =
        AsModule.call(
                dsl,
                "product",
                tenant,
                tx -> ProductSeeds.insert(tx, values, base.minus(Duration.ofDays(1))))
            .stream()
            .filter(ProductSeeds.Seeded::onSale)
            .map(s ->
                new ProductOffer(new ProductId(s.publicId()), new Money(s.unitPrice()), s.onSale()))
            .toList();
    final OrderSeeds.Confirmed confirmed =
        AsModule.call(dsl, "ordering", tenant, tx -> OrderSeeds.insert(tx, offers, values, base));
    AsModule.run(
        dsl,
        "payment",
        tenant,
        tx -> {
          insertPayment(tx, values, confirmed.paid(), false);
          insertPayment(tx, values, confirmed.declined(), true);
        });
  }

  /** 注文の合計金額で、確定の 1 分後に決済記録を入れる。決済の ID は客先注文番号から決める。 */
  private static void insertPayment(
      final DSLContext dsl, final SeedValues values, final Order order, final boolean declined) {
    PaymentSeeds.insert(
        dsl,
        values.id(order.customerOrderCode() + "/payment"),
        order.id().value(),
        order.total().amount(),
        declined,
        order.orderedAt().plus(Duration.ofMinutes(1)));
  }
}

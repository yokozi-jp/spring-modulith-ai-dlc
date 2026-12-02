package com.example.demo.product.infrastructure.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.product.domain.model.Product;
import com.example.demo.product.domain.model.ProductRepository;
import com.example.demo.product.domain.model.SalesState;
import com.example.demo.shared.persistence.TableWriter;
import com.example.demo.shared.persistence.TestCommonColumns;
import com.example.demo.testkit.DatabaseTest;
import com.example.demo.testkit.UniqueCodes;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.jooq.DSLContext;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;

/** 商品の保存と読み戻しを検証する。共通カラムと競合の変換は TableWriterTest が確かめる。 */
@DatabaseTest
class JooqProductRepositoryTest {

  /** 保存の時刻。 */
  private static final Instant ADDED_AT = Instant.parse("2026-10-05T01:00:00.123456Z");

  /** テスト対象が使う jOOQ のコンテキスト。 */
  @Autowired private DSLContext dsl;

  @Test
  @DisplayName("保存した商品を、すべての値とロック番号ごと読み戻せる")
  void addsAndFindsProduct() {
    final String productCode = UniqueCodes.next("P");
    final Product product =
        Product.register(
            productCode, "ボールペン", new BigDecimal("120.50"), new SalesState.Discontinued());
    final ProductRepository repository = repository();

    TestCommonColumns.runAs(() -> repository.add(product));

    assertThat(repository.findByIds(List.of(product.id())))
        .singleElement()
        .satisfies(found -> {
          assertThat(found.id()).isEqualTo(product.id());
          assertThat(found.productCode()).isEqualTo(productCode);
          assertThat(found.productName()).isEqualTo("ボールペン");
          assertThat(found.unitPrice()).isEqualByComparingTo("120.50");
          assertThat(found.salesState()).isEqualTo(new SalesState.Discontinued());
          assertThat(found.lockNo()).isEqualTo(1L);
        });
  }

  @ParameterizedTest(name = "{0}")
  @EnumSource(SalesState.Kind.class)
  @DisplayName("各販売の状態の商品を保存して読み戻すと、同じ販売の状態になる")
  void addsAndFindsEverySalesState(final SalesState.Kind kind) {
    final SalesState salesState =
        switch (kind) {
          case ON_SALE -> new SalesState.OnSale();
          case DISCONTINUED -> new SalesState.Discontinued();
        };
    final Product product =
        Product.register(UniqueCodes.next("P"), "ボールペン", new BigDecimal("120.50"), salesState);
    final ProductRepository repository = repository();

    TestCommonColumns.runAs(() -> repository.add(product));

    assertThat(repository.findByIds(List.of(product.id())))
        .as("productId=%s の販売の状態", product.id().value())
        .singleElement()
        .satisfies(found -> assertThat(found.salesState()).isEqualTo(salesState));
  }

  private ProductRepository repository() {
    return new JooqProductRepository(dsl, new TableWriter(dsl, TestCommonColumns.at(ADDED_AT)));
  }
}

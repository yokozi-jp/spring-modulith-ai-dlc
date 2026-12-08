package com.example.demo.product;

import com.example.demo.shared.persistence.TestCommonColumns;
import com.example.demo.testkit.SeedValues;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import net.datafaker.Faker;
import org.jooq.DSLContext;

/**
 * 開発用の代表データ（#114）の商品を入れる。商品を足すときは {@link #SPECS} に 1 行足す。
 *
 * <p>名前、単価、ID は商品コードから決まるので、足しても、ほかの商品の値は変わらない。
 */
public final class ProductSeeds {

  /** シーダーが書く {@code *_pgm_cd}。 */
  private static final String PGM_CD = "product.SeedLocalData";

  /** 入れる商品。 */
  private static final List<Spec> SPECS =
      List.of(
          new Spec("SEED-P01", true),
          new Spec("SEED-P02", true),
          new Spec("SEED-P03", true),
          new Spec("SEED-P04", true),
          new Spec("SEED-P05", false));

  private ProductSeeds() {}

  /**
   * 入れる商品。販売終了にする商品だけ {@code onSale} を false にする。
   *
   * @param productCode 商品コード。テナントの中で、ほかの表の行のキーと重ならない値にする
   * @param onSale 販売中か
   */
  private record Spec(String productCode, boolean onSale) {}

  /**
   * 入れた商品。
   *
   * @param productCode 商品コード
   * @param publicId 商品 ID
   * @param unitPrice 単価
   * @param onSale 販売中か
   */
  public record Seeded(String productCode, UUID publicId, BigDecimal unitPrice, boolean onSale) {}

  /** 商品を入れ、{@link #SPECS} の順に返す。 */
  public static List<Seeded> insert(
      final DSLContext dsl, final SeedValues values, final Instant registeredAt) {
    final List<Seeded> seeded = new ArrayList<>();
    TestCommonColumns.runAs(
        PGM_CD,
        () -> {
          for (final Spec spec : SPECS) {
            final Faker faker = values.faker(spec.productCode());
            final String productName = faker.commerce().productName();
            final BigDecimal unitPrice =
                BigDecimal.valueOf(faker.number().numberBetween(10, 500) * 10L).setScale(2);
            final UUID publicId = values.id(spec.productCode());
            TestProducts.insert(
                dsl,
                publicId,
                spec.productCode(),
                productName,
                unitPrice,
                spec.onSale() ? "ON_SALE" : "DISCONTINUED",
                registeredAt);
            seeded.add(new Seeded(spec.productCode(), publicId, unitPrice, spec.onSale()));
          }
        });
    return List.copyOf(seeded);
  }
}

package com.example.demo.testkit;

import com.example.demo.shared.tenancy.TenantId;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Random;
import java.util.UUID;
import net.datafaker.Faker;

/**
 * 開発用の代表データ（#114）の値を、行の自然キー（商品コード、客先注文番号など）から決める。
 *
 * <p>値は、seed とテナントとキーだけで決まる。1 本の乱数を順に引かないので、行やテナントを足しても、ほかの行の値と ID は変わらない。
 * キーはテナントの中で行ごとに一意にする。同じキーで {@link #id} を 2 回呼ぶと、同じ ID を返す。
 */
public final class SeedValues {

  /** 代表データの seed。変えると、すべての値と ID が変わる。 */
  private static final long SEED = 114L;

  /** UUID の version のビット。消してから {@link #VERSION_4} を立てる。 */
  private static final long VERSION_MASK = 0xF000L;

  /** version 4 を表すビット。 */
  private static final long VERSION_4 = 0x4000L;

  /** UUID の variant の下位のビットを残すマスク。 */
  private static final long VARIANT_MASK = 0x3FFF_FFFF_FFFF_FFFFL;

  /** variant を RFC 4122 にする上位のビット。 */
  private static final long VARIANT_RFC_4122 = 0x8000_0000_0000_0000L;

  /** 値を決めるテナント。 */
  private final TenantId tenant;

  private SeedValues(final TenantId tenant) {
    this.tenant = tenant;
  }

  /** テナントの代表データの値を決める。 */
  public static SeedValues of(final TenantId tenant) {
    return new SeedValues(tenant);
  }

  /** キーの行の {@code public_id} を、UUID v4（ADR-060）の形で返す。 */
  public UUID id(final String key) {
    final UUID hashed = hashed("id", key);
    return new UUID(
        (hashed.getMostSignificantBits() & ~VERSION_MASK) | VERSION_4,
        (hashed.getLeastSignificantBits() & VARIANT_MASK) | VARIANT_RFC_4122);
  }

  /** キーの行の名前や金額を作る Faker を返す。同じキーなら、呼ぶたびに同じ値の列を返す。 */
  public Faker faker(final String key) {
    return new Faker(Locale.ENGLISH, new Random(hashed("faker", key).getMostSignificantBits()));
  }

  private UUID hashed(final String purpose, final String key) {
    return UUID.nameUUIDFromBytes(
        (SEED + "/" + tenant + "/" + purpose + "/" + key).getBytes(StandardCharsets.UTF_8));
  }
}

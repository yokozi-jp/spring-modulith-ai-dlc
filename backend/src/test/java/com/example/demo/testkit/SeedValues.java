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
 * キーは、テナントの中で、表をまたいで一意にする（商品コードは {@code SEED-P}、客先注文番号は {@code SEED-C}、決済は {@code <客先注文番号>/payment}
 * で重ならない）。
 *
 * @param tenant 値を決めるテナント
 */
public record SeedValues(TenantId tenant) {

  /** 代表データの seed。変えると、すべての値と ID が変わる。 */
  private static final long SEED = 114L;

  /** キーの行の {@code public_id} を、UUID v4（ADR-060）の形で返す。 */
  public UUID id(final String key) {
    final UUID hashed = hashed("id", key);
    // version を 4、variant を RFC 4122 にする。
    return new UUID(
        (hashed.getMostSignificantBits() & ~0xF000L) | 0x4000L,
        (hashed.getLeastSignificantBits() & 0x3FFF_FFFF_FFFF_FFFFL) | 0x8000_0000_0000_0000L);
  }

  /**
   * キーの行の名前や金額を作る Faker を返す。同じキーなら、呼ぶたびに同じ値の列を返す。
   *
   * <p>1 つのキーの中では、値を引く順が値を決める。属性を足すときは、既存の呼び出しの後ろに足す。
   */
  public Faker faker(final String key) {
    return new Faker(Locale.ENGLISH, new Random(hashed("faker", key).getMostSignificantBits()));
  }

  private UUID hashed(final String purpose, final String key) {
    return UUID.nameUUIDFromBytes(
        (SEED + "/" + tenant.value() + "/" + purpose + "/" + key).getBytes(StandardCharsets.UTF_8));
  }
}

package com.example.demo.testkit;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.shared.tenancy.TenantId;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 開発用の代表データの値が、ほかのキーを引いても変わらないことを確かめる。 */
class SeedValuesTest {

  /** 値を決めるテナント。 */
  private static final TenantId TRADING =
      new TenantId(UUID.fromString("00000000-0000-4000-8000-000000000001"));

  @Test
  @DisplayName("ほかのキーを先に呼んでも、キーの ID と名前と単価は変わらない")
  void otherKeysDoNotShiftValues() {
    final SeedValues alone = new SeedValues(TRADING);
    final UUID aloneId = alone.id("SEED-P02");
    final String aloneName = alone.faker("SEED-P02").commerce().productName();
    final int alonePrice = alone.faker("SEED-P02").number().numberBetween(10, 500);

    final SeedValues crowded = new SeedValues(TRADING);
    crowded.faker("SEED-P01").commerce().productName();
    crowded.id("SEED-P01");
    crowded.id("SEED-P00");

    assertThat(crowded.id("SEED-P02")).isEqualTo(aloneId);
    assertThat(crowded.faker("SEED-P02").commerce().productName()).isEqualTo(aloneName);
    assertThat(crowded.faker("SEED-P02").number().numberBetween(10, 500)).isEqualTo(alonePrice);
  }
}

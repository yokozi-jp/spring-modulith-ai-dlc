package com.example.demo.testkit;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.shared.tenancy.TenantId;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 開発用の代表データの値が、seed とテナントとキーだけで決まることを確かめる。 */
class SeedValuesTest {

  /** 1 つ目のテナント。 */
  private static final TenantId TRADING =
      new TenantId(UUID.fromString("00000000-0000-4000-8000-000000000001"));

  /** 2 つ目のテナント。 */
  private static final TenantId MATERIALS =
      new TenantId(UUID.fromString("00000000-0000-4000-8000-000000000002"));

  @Test
  @DisplayName("同じテナントとキーなら、何度呼んでも同じ ID と同じ名前と単価になる")
  void sameTenantAndKeyGiveSameValues() {
    final SeedValues first = SeedValues.of(TRADING);
    final SeedValues second = SeedValues.of(TRADING);

    assertThat(first.id("SEED-P01")).isEqualTo(second.id("SEED-P01"));
    assertThat(first.faker("SEED-P01").commerce().productName())
        .isEqualTo(second.faker("SEED-P01").commerce().productName());
    assertThat(first.faker("SEED-P01").number().numberBetween(10, 500))
        .isEqualTo(second.faker("SEED-P01").number().numberBetween(10, 500));
  }

  @Test
  @DisplayName("ほかのキーを先に呼んでも、キーの値は変わらない")
  void otherKeysDoNotShiftValues() {
    final String alone = SeedValues.of(TRADING).faker("SEED-P02").commerce().productName();
    final UUID aloneId = SeedValues.of(TRADING).id("SEED-P02");

    final SeedValues crowded = SeedValues.of(TRADING);
    crowded.faker("SEED-P01").commerce().productName();
    crowded.id("SEED-P01");
    crowded.id("SEED-P00");

    assertThat(crowded.faker("SEED-P02").commerce().productName()).isEqualTo(alone);
    assertThat(crowded.id("SEED-P02")).isEqualTo(aloneId);
  }

  @Test
  @DisplayName("キーが違うか、テナントが違えば、ID は重ならない")
  void differentKeysOrTenantsGiveDifferentIds() {
    final List<UUID> ids =
        List.of(
            SeedValues.of(TRADING).id("SEED-P01"),
            SeedValues.of(TRADING).id("SEED-P02"),
            SeedValues.of(TRADING).id("SEED-C01"),
            SeedValues.of(TRADING).id("SEED-C01/payment"),
            SeedValues.of(MATERIALS).id("SEED-P01"));

    assertThat(ids).doesNotHaveDuplicates();
  }

  @Test
  @DisplayName("ID は UUID v4（variant 2）の形である")
  void idsAreVersion4() {
    final UUID id = SeedValues.of(TRADING).id("SEED-P01");

    assertThat(List.of(id.version(), id.variant())).isEqualTo(List.of(4, 2));
  }
}

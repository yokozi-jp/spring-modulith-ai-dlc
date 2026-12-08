package com.example.demo.harness.infrastructure.persistence;

import static com.example.demo.jooq.harness.Harness.T_LEDGER;
import static com.example.demo.jooq.harness.Harness.T_LEDGER_ENTRY;
import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.harness.infrastructure.persistence.JooqLedgerRepository.Ledger;
import com.example.demo.shared.persistence.TableWriter;
import com.example.demo.shared.persistence.TestCommonColumns;
import com.example.demo.testkit.AsTenant;
import com.example.demo.testkit.DatabaseTest;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.jooq.DSLContext;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * テスト専用の harness のテストのトランザクションが harness のロールとテストのテナントで動き、重複を許す集約の保存が RLS の表で 2
 * 回目を入れないことを確かめる（ADR-094、ADR-129）。
 */
@DatabaseTest
class JooqLedgerRepositoryTest {

  /** 行の時刻。マイクロ秒の精度にする。 */
  private static final Instant NOW = Instant.parse("2026-10-06T01:02:03.123456Z");

  /** テスト用の DB の jOOQ のコンテキスト。テストごとにロールバックする。 */
  @Autowired private DSLContext dsl;

  @Test
  @DisplayName("harness のテストクラスのトランザクションは、harness のロールとテストのテナントで動く")
  void testTransactionRunsAsModuleRoleInTestTenant() {
    assertThat(dsl.fetchValue("select current_user")).isEqualTo("harness_module");
    assertThat(dsl.fetchValue("select current_setting('app.current_tenant')"))
        .isEqualTo(AsTenant.TENANT.toString());
  }

  @Test
  @DisplayName("同じ元帳コードの 2 回目の追加は、入れずに false を返し、明細も足さない")
  void secondAddOfSameCodeIsSkipped() {
    final JooqLedgerRepository ledgers =
        new JooqLedgerRepository(new TableWriter(dsl, TestCommonColumns.at(NOW)));

    final boolean first =
        TestCommonColumns.callAs(
            () -> ledgers.add(new Ledger(UUID.randomUUID(), "L-1", 1), List.of(1, 2)));
    final boolean second =
        TestCommonColumns.callAs(
            () -> ledgers.add(new Ledger(UUID.randomUUID(), "L-1", 1), List.of(3)));

    assertThat(List.of(first, second)).containsExactly(true, false);
    assertThat(dsl.fetchCount(T_LEDGER, T_LEDGER.LEDGER_CODE.eq("L-1"))).isEqualTo(1);
    assertThat(
            dsl.select(T_LEDGER_ENTRY.ENTRY_NO).from(T_LEDGER_ENTRY).fetch(T_LEDGER_ENTRY.ENTRY_NO))
        .containsExactlyInAnyOrder(1, 2);
    assertThat(
            dsl.select(T_LEDGER.TENANT_PUBLIC_ID)
                .from(T_LEDGER)
                .fetchSingle(T_LEDGER.TENANT_PUBLIC_ID))
        .isEqualTo(AsTenant.TENANT.value());
  }
}

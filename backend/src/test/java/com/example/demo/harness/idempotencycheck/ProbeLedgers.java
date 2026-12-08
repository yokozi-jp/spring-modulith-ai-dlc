package com.example.demo.harness.idempotencycheck;

import static com.example.demo.jooq.harness.Harness.T_LEDGER;

import com.example.demo.harness.HarnessModule;
import com.example.demo.shared.persistence.TestCommonColumns;
import com.example.demo.shared.tenancy.TenantId;
import com.example.demo.testkit.AsModule;
import java.time.Instant;
import java.util.UUID;
import org.jooq.DSLContext;
import org.jooq.InsertSetMoreStep;
import org.jooq.Record;
import org.jooq.Record1;
import org.jooq.SelectConditionStep;

/**
 * 自己検査のリスナーと入力例が読み書きする {@code harness.t_ledger} の行。
 *
 * <p>リスナーは {@code harness} のパッケージに置くため、トランザクションの名前から {@code harness} のロールで、イベントのテナントで動く。
 */
/* package */ final class ProbeLedgers {

  /** リスナーが変えた後の元帳の状態。 */
  /* package */ static final String CLOSED = "CLOSED";

  /** 行の時刻。マイクロ秒の精度にする。 */
  private static final Instant T0 = Instant.parse("2026-10-06T01:02:03.123456Z");

  /** 前提の元帳の状態。リスナーはこれを {@link #CLOSED} に変える。 */
  private static final String OPEN = "OPEN";

  private ProbeLedgers() {}

  /** テナントに状態 {@code OPEN} の元帳の行を入れ、その ID を返す。 */
  /* package */ static UUID openLedger(final DSLContext dsl, final TenantId tenant) {
    final UUID publicId = UUID.randomUUID();
    AsModule.run(
        dsl,
        HarnessModule.MODULE,
        tenant,
        tx -> TestCommonColumns.runAs(() -> values(tx, publicId, OPEN).execute()));
    return publicId;
  }

  /** 元帳の行を、状態 {@code CLOSED} で入れる。一意索引の衝突は例外になる。 */
  /* package */ static void insertClosed(final DSLContext dsl, final UUID ledgerId) {
    TestCommonColumns.runAs(() -> values(dsl, ledgerId, CLOSED).execute());
  }

  /** 元帳の行を、状態 {@code CLOSED} で {@code INSERT ... ON CONFLICT DO NOTHING} で入れる。 */
  /* package */ static void insertClosedIfAbsent(final DSLContext dsl, final UUID ledgerId) {
    TestCommonColumns.runAs(() -> values(dsl, ledgerId, CLOSED).onConflictDoNothing().execute());
  }

  /** 元帳の残高に 1 を足し、状態を {@code CLOSED} にする。 */
  /* package */ static void addOne(final DSLContext dsl, final UUID ledgerId) {
    dsl.update(T_LEDGER)
        .set(T_LEDGER.BALANCE, T_LEDGER.BALANCE.plus(1))
        .set(T_LEDGER.LEDGER_STATUS_TYP, CLOSED)
        .where(T_LEDGER.PUBLIC_ID.eq(ledgerId))
        .execute();
  }

  /**
   * 元帳の状態を読み、{@code OPEN} なら {@link #addOne} する。
   *
   * @param lock 状態を {@code SELECT ... FOR UPDATE} で読むか。{@code false} ならロックを取らずに読む
   */
  /* package */ static void addOneIfOpen(
      final DSLContext dsl, final UUID ledgerId, final boolean lock) {
    final SelectConditionStep<Record1<String>> select =
        dsl.select(T_LEDGER.LEDGER_STATUS_TYP)
            .from(T_LEDGER)
            .where(T_LEDGER.PUBLIC_ID.eq(ledgerId));
    final String status =
        (lock ? select.forUpdate() : select).fetchSingle(T_LEDGER.LEDGER_STATUS_TYP);
    if (OPEN.equals(status)) {
      addOne(dsl, ledgerId);
    }
  }

  private static InsertSetMoreStep<Record> values(
      final DSLContext tx, final UUID publicId, final String status) {
    return tx.insertInto(T_LEDGER)
        .set(T_LEDGER.PUBLIC_ID, publicId)
        .set(T_LEDGER.LEDGER_CODE, publicId.toString().substring(0, 20))
        .set(T_LEDGER.LEDGER_STATUS_TYP, status)
        .set(T_LEDGER.BALANCE, 0)
        .set(TestCommonColumns.at(T0).forInsert(T_LEDGER));
  }
}

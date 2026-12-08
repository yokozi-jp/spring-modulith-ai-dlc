package com.example.demo.harness.application;

import static com.example.demo.jooq.harness.Harness.T_LEDGER;

import com.example.demo.harness.HarnessModule;
import com.example.demo.harness.LedgerOpened;
import com.example.demo.shared.persistence.TestCommonColumns;
import com.example.demo.shared.tenancy.TenantId;
import com.example.demo.testkit.AsModule;
import com.example.demo.testkit.idempotency.ListenerExample;
import com.example.demo.testkit.idempotency.ListenerId;
import java.time.Instant;
import java.util.UUID;
import org.jooq.DSLContext;

/** {@link LedgerOpenedListener} の冪等性の全件のテストの入力例。開いた元帳と、その {@link LedgerOpened} を作る。 */
public final class LedgerOpenedListenerExample implements ListenerExample {

  /** 元帳を開いた時刻。マイクロ秒の精度にする。 */
  private static final Instant OPENED_AT = Instant.parse("2026-10-06T01:02:03.123456Z");

  /** 元帳を書く jOOQ のコンテキスト。 */
  private final DSLContext dsl;

  /** 元帳を書く jOOQ のコンテキストを受け取る。 */
  public LedgerOpenedListenerExample(final DSLContext dsl) {
    this.dsl = dsl;
  }

  @Override
  public ListenerId listener() {
    return ListenerId.forListener(LedgerOpenedListener.class);
  }

  @Override
  public Object prepare(final TenantId tenant) {
    final UUID ledgerId = UUID.randomUUID();
    AsModule.run(
        dsl,
        HarnessModule.MODULE,
        tenant,
        tx ->
            TestCommonColumns.runAs(() ->
                tx.insertInto(T_LEDGER)
                    .set(T_LEDGER.PUBLIC_ID, ledgerId)
                    .set(T_LEDGER.LEDGER_STATUS_TYP, "OPEN")
                    .set(T_LEDGER.BALANCE, 0)
                    .set(TestCommonColumns.at(OPENED_AT).forInsert(T_LEDGER))
                    .execute()));
    return new LedgerOpened(ledgerId, OPENED_AT, tenant);
  }
}

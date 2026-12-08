package com.example.demo.harness.application;

import static com.example.demo.jooq.harness.Harness.T_LEDGER;

import com.example.demo.harness.HarnessQueries;
import com.example.demo.shared.failure.NotFoundException;
import java.util.List;
import java.util.UUID;
import org.jooq.DSLContext;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.transaction.annotation.Transactional;

/** 選んだテナントの元帳を読む。 */
@TestComponent
class HarnessQueryService implements HarnessQueries {

  /** 元帳を読む jOOQ のコンテキスト。 */
  private final DSLContext dsl;

  /** 元帳を読む jOOQ のコンテキストを受け取る。 */
  /* package */ HarnessQueryService(final DSLContext dsl) {
    this.dsl = dsl;
  }

  @Override
  @Transactional(readOnly = true)
  public List<UUID> ledgers() {
    return dsl.select(T_LEDGER.PUBLIC_ID)
        .from(T_LEDGER)
        .orderBy(T_LEDGER.PUBLIC_ID)
        .fetch(T_LEDGER.PUBLIC_ID);
  }

  @Override
  @Transactional(readOnly = true)
  public String ledgerStatus(final UUID ledgerId) {
    return dsl.select(T_LEDGER.LEDGER_STATUS_TYP)
        .from(T_LEDGER)
        .where(T_LEDGER.PUBLIC_ID.eq(ledgerId))
        .fetchOptional(T_LEDGER.LEDGER_STATUS_TYP)
        .orElseThrow(() -> new NotFoundException("ledger not found: ledgerId=" + ledgerId));
  }
}

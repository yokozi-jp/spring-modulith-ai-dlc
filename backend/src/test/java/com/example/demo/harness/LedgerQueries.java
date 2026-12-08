package com.example.demo.harness;

import static com.example.demo.jooq.harness.Harness.T_LEDGER;

import com.example.demo.shared.failure.NotFoundException;
import java.util.List;
import java.util.UUID;
import org.jooq.DSLContext;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.transaction.annotation.Transactional;

/** 選んだテナントの元帳を読む。 */
@TestComponent
class LedgerQueries {

  /** 元帳を読む jOOQ のコンテキスト。 */
  private final DSLContext dsl;

  /* package */ LedgerQueries(final DSLContext dsl) {
    this.dsl = dsl;
  }

  /** 元帳の公開IDを、公開IDの順に返す。 */
  @Transactional(readOnly = true)
  public List<UUID> list() {
    return dsl.select(T_LEDGER.PUBLIC_ID)
        .from(T_LEDGER)
        .orderBy(T_LEDGER.PUBLIC_ID)
        .fetch(T_LEDGER.PUBLIC_ID);
  }

  /**
   * 元帳の状態区分を返す。
   *
   * @throws NotFoundException 元帳がない場合
   */
  @Transactional(readOnly = true)
  public String status(final UUID ledgerId) {
    return dsl.select(T_LEDGER.LEDGER_STATUS_TYP)
        .from(T_LEDGER)
        .where(T_LEDGER.PUBLIC_ID.eq(ledgerId))
        .fetchOptional(T_LEDGER.LEDGER_STATUS_TYP)
        .orElseThrow(() -> new NotFoundException("ledger not found: ledgerId=" + ledgerId));
  }
}

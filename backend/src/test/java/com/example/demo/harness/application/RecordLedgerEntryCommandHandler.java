package com.example.demo.harness.application;

import static com.example.demo.jooq.harness.Harness.T_LEDGER;
import static com.example.demo.jooq.harness.Harness.T_LEDGER_ENTRY;

import com.example.demo.shared.persistence.CommonColumns;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.jooq.DSLContext;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.transaction.annotation.Transactional;

/** 元帳の最初の明細を記録する。記録済みなら何もしない。 */
@Slf4j
@TestComponent
public class RecordLedgerEntryCommandHandler {

  /** 最初の明細の番号。 */
  private static final int FIRST_ENTRY = 1;

  /** 元帳を読み、明細を書く jOOQ のコンテキスト。 */
  private final DSLContext dsl;

  /** 明細の共通カラム。 */
  private final CommonColumns commonColumns;

  /** 元帳を読み明細を書く jOOQ のコンテキストと、明細の共通カラムを受け取る。 */
  /* package */ RecordLedgerEntryCommandHandler(
      final DSLContext dsl, final CommonColumns commonColumns) {
    this.dsl = dsl;
    this.commonColumns = commonColumns;
  }

  /**
   * 元帳の最初の明細を {@code INSERT ... ON CONFLICT DO NOTHING} で記録し、INFO のログを出す。
   *
   * @param command 明細を記録する元帳
   */
  @Transactional
  public void handle(final RecordLedgerEntryCommand command) {
    final UUID ledgerId = command.ledgerId();
    final Long id =
        dsl.select(T_LEDGER.LEDGER_ID)
            .from(T_LEDGER)
            .where(T_LEDGER.PUBLIC_ID.eq(ledgerId))
            .fetchSingle(T_LEDGER.LEDGER_ID);
    dsl.insertInto(T_LEDGER_ENTRY)
        .set(T_LEDGER_ENTRY.LEDGER_ID, id)
        .set(T_LEDGER_ENTRY.ENTRY_NO, FIRST_ENTRY)
        .set(commonColumns.forInsert(T_LEDGER_ENTRY))
        .onConflictDoNothing()
        .execute();
    log.atInfo().addKeyValue("ledger.id", ledgerId).log("Ledger first entry ensured");
  }
}

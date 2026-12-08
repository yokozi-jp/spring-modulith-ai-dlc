package com.example.demo.harness.infrastructure.persistence;

import static com.example.demo.jooq.harness.Harness.H_LEDGER_ENTRY;
import static com.example.demo.jooq.harness.Harness.T_LEDGER;
import static com.example.demo.jooq.harness.Harness.T_LEDGER_ENTRY;

import com.example.demo.shared.concurrency.Versioned;
import com.example.demo.shared.persistence.AggregateTable;
import com.example.demo.shared.persistence.ChildTable;
import com.example.demo.shared.persistence.TableWriter;
import java.util.List;
import java.util.UUID;
import org.jooq.Record;
import org.springframework.boot.test.context.TestComponent;

/** 元帳の集約を、ルートの {@code t_ledger} と子の {@code t_ledger_entry} に保存する。 */
@TestComponent
class JooqLedgerRepository {

  /** 元帳明細。元帳の中の行は明細番号で同定し、削除する前の行は履歴の表に写す。 */
  /* package */ static final ChildTable<Record> ENTRIES =
      ChildTable.of(
          T_LEDGER_ENTRY, T_LEDGER_ENTRY.LEDGER_ID, H_LEDGER_ENTRY, T_LEDGER_ENTRY.ENTRY_NO);

  /** 元帳の集約。同じテナントの同じ元帳コードの 2 回目の追加は、処理済みとして入れない。 */
  /* package */ static final AggregateTable<Record, UUID, Ledger> LEDGER =
      AggregateTable.ofIdempotentOn(
          T_LEDGER,
          T_LEDGER.PUBLIC_ID,
          Ledger::ledgerId,
          T_LEDGER.LEDGER_ID,
          List.of(T_LEDGER.TENANT_PUBLIC_ID, T_LEDGER.LEDGER_CODE),
          ENTRIES);

  /** 集約を保存する shared の入口。 */
  private final TableWriter tableWriter;

  /* package */ JooqLedgerRepository(final TableWriter tableWriter) {
    this.tableWriter = tableWriter;
  }

  /**
   * 開いた元帳を、明細番号の明細とともに入れる。
   *
   * @param ledger 開いた元帳
   * @param entryNumbers 明細番号
   * @return 入れたら {@code true}。同じ元帳コードの元帳があり、入れなかったら {@code false}
   */
  /* package */ boolean add(final Ledger ledger, final List<Integer> entryNumbers) {
    return tableWriter.insert(
        LEDGER,
        ledger,
        set ->
            set.set(T_LEDGER.LEDGER_CODE, ledger.code())
                .set(T_LEDGER.LEDGER_STATUS_TYP, "OPEN")
                .set(T_LEDGER.BALANCE, 0),
        ENTRIES.rows(entryNumbers, (number, set) -> set.set(T_LEDGER_ENTRY.ENTRY_NO, number)));
  }

  /**
   * 元帳。
   *
   * @param ledgerId 元帳公開ID
   * @param code 元帳コード
   * @param lockNo 読んだときの {@code lock_no}
   */
  /* package */ record Ledger(UUID ledgerId, String code, long lockNo) implements Versioned {}
}

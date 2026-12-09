package com.example.demo.harness.application;

import com.example.demo.harness.LedgerOpened;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.modulith.events.ApplicationModuleListener;

/** 元帳を開いたことを受け取り、最初の明細を記録する。 */
@TestComponent
class LedgerOpenedListener {

  /** 明細を記録する CommandHandler。 */
  private final RecordLedgerEntryCommandHandler recordEntry;

  /** 明細を記録する CommandHandler を受け取る。 */
  /* package */ LedgerOpenedListener(final RecordLedgerEntryCommandHandler recordEntry) {
    this.recordEntry = recordEntry;
  }

  /** イベントの元帳の最初の明細を記録する。 */
  @ApplicationModuleListener
  public void on(final LedgerOpened event) {
    recordEntry.handle(new RecordLedgerEntryCommand(event.ledgerId()));
  }
}

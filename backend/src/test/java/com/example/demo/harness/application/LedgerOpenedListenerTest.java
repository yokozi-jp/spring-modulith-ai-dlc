package com.example.demo.harness.application;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.harness.LedgerOpened;
import com.example.demo.shared.tenancy.TenantId;
import com.example.demo.testkit.AppUsers;
import com.example.demo.testkit.AsTenant;
import com.example.demo.testkit.BindTestTenantExtension;
import com.example.demo.testkit.CapturedLogRecords;
import com.example.demo.testkit.CommittedDatabaseTest;
import com.example.demo.testkit.ReinstallLogAppenderExtension;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.sdk.logs.data.LogRecordData;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.awaitility.Awaitility;
import org.jooq.DSLContext;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * {@link LedgerOpenedListener} の中のログが、イベントのテナントの {@code tenant.id} を持ち、発行したスレッドの MDC の {@code
 * user.id} を持たないことを確かめる（ADR-105、ADR-110）。
 *
 * <p>テストのスレッドは {@link BindTestTenantExtension} で {@link AsTenant#TENANT} を束縛し、要求の中で発行したときと同じく MDC
 * に利用者を入れる。イベントは別のテナントの元帳のものにする。
 */
@CommittedDatabaseTest
@ExtendWith({BindTestTenantExtension.class, ReinstallLogAppenderExtension.class})
class LedgerOpenedListenerTest {

  /** 発行するスレッドのテナント（{@link AsTenant#TENANT}）でない、元帳のテナント。 */
  private static final TenantId TENANT_B =
      new TenantId(UUID.fromString("0b0b0b0b-0000-4000-8000-00000000000b"));

  /** リスナーのログを待つ上限。 */
  private static final Duration AWAIT_LIMIT = Duration.ofSeconds(10);

  /** イベントを出版する。 */
  @Autowired private ApplicationEventPublisher publisher;

  /** 出版を書くトランザクション。 */
  @Autowired private TransactionTemplate transactions;

  /** 元帳を入れる jOOQ のコンテキスト。 */
  @Autowired private DSLContext dsl;

  /** OTLP へ送る LogRecord。 */
  @Autowired private CapturedLogRecords capturedLogRecords;

  @Test
  @DisplayName("リスナーの中のログは、イベントのテナントの tenant.id を持ち、発行したスレッドの MDC の tenant.id と user.id を持たない")
  void listenerLogCarriesEventTenantAndNotPublisherUser() {
    final LedgerOpened event =
        (LedgerOpened) new LedgerOpenedListenerExample(dsl).prepare(TENANT_B);

    try (MDC.MDCCloseable ignored = MDC.putCloseable("user.id", AppUsers.USER_ID)) {
      transactions.executeWithoutResult(status -> publisher.publishEvent(event));
    }

    final LogRecordData log =
        Awaitility.await("ledger=" + event.ledgerId() + " の明細を記録したログ")
            .atMost(AWAIT_LIMIT)
            .until(() -> entryLog(event.ledgerId()), Optional::isPresent)
            .orElseThrow(() -> new AssertionError("ledger=" + event.ledgerId() + " の明細を記録したログがない"));
    assertThat(log.getAttributes().get(AttributeKey.stringKey("tenant.id")))
        .as("リスナーのログのテナント")
        .isEqualTo(TENANT_B.toString());
    assertThat(log.getAttributes().get(AttributeKey.stringKey("user.id")))
        .as("リスナーのログの利用者")
        .isNull();
  }

  /** 元帳の明細を記録した {@link RecordLedgerEntryCommandHandler} のログ。 */
  private Optional<LogRecordData> entryLog(final UUID ledger) {
    return capturedLogRecords.withScope(RecordLedgerEntryCommandHandler.class.getName()).stream()
        .filter(record ->
            ledger
                .toString()
                .equals(record.getAttributes().get(AttributeKey.stringKey("ledger.id"))))
        .findFirst();
  }
}

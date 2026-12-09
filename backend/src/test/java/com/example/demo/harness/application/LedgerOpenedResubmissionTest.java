package com.example.demo.harness.application;

import static com.example.demo.jooq.harness.Harness.T_LEDGER;
import static com.example.demo.jooq.harness.Harness.T_LEDGER_ENTRY;
import static com.example.demo.jooq.modulith.Tables.EVENT_PUBLICATION;
import static com.example.demo.jooq.modulith.Tables.EVENT_PUBLICATION_ARCHIVE;
import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.harness.HarnessModule;
import com.example.demo.harness.LedgerOpened;
import com.example.demo.shared.persistence.TestCommonColumns;
import com.example.demo.shared.tenancy.TenantId;
import com.example.demo.testkit.AsModule;
import com.example.demo.testkit.AsTenant;
import com.example.demo.testkit.CapturedLogRecords;
import com.example.demo.testkit.CommittedDatabaseTest;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.api.logs.Severity;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Predicate;
import org.awaitility.Awaitility;
import org.jooq.DSLContext;
import org.jooq.Record2;
import org.jooq.impl.DSL;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.modulith.events.FailedEventPublications;
import org.springframework.modulith.events.ResubmissionOptions;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 失敗した {@link LedgerOpened} の出版を、テナントを束縛していないスレッドから再投入したときのテナントの扱いを、テスト専用の harness
 * のリスナーで確かめる（ADR-107、ADR-151）。
 *
 * <p>定期の再投入はスケジューラのスレッドで動き、テナントを束縛しない。同じ状態にするため、{@code BindTestTenantExtension}
 * を付けず、テストの利用者のテナントでもない別のテナントの元帳を使う。リスナーは、元帳がまだなければ失敗する。
 */
@CommittedDatabaseTest
class LedgerOpenedResubmissionTest {

  /** テストの利用者のテナント（{@link AsTenant#TENANT}）でない、元帳のテナント。 */
  private static final TenantId TENANT_B =
      new TenantId(UUID.fromString("0b0b0b0b-0000-4000-8000-00000000000b"));

  /** 失敗した出版の ERROR を記録する Spring の処理。 */
  private static final String ASYNC_ERROR_SCOPE =
      "org.springframework.aop.interceptor.SimpleAsyncUncaughtExceptionHandler";

  /** 出版の状態を待つ上限。 */
  private static final Duration AWAIT_LIMIT = Duration.ofSeconds(10);

  /** 出版の状態。 */
  private static final String FAILED = "FAILED";

  /** イベントを出版する。 */
  @Autowired private ApplicationEventPublisher publisher;

  /** 出版を書くトランザクション。 */
  @Autowired private TransactionTemplate transactions;

  /** 失敗した出版の再投入。 */
  @Autowired private FailedEventPublications failedEventPublications;

  /** 出版の時刻を戻し、元帳と明細を読み書きする jOOQ のコンテキスト。 */
  @Autowired private DSLContext dsl;

  /** アプリケーションの時計。 */
  @Autowired private Clock clock;

  /** OTLP へ送る LogRecord。 */
  @Autowired private CapturedLogRecords capturedLogRecords;

  @Test
  @DisplayName("別のテナントの失敗した出版を、テナントを束縛していないスレッドから再投入すると、イベントのテナントで明細を記録する")
  void failedPublicationIsResubmittedInItsEventTenant() {
    final UUID ledger = UUID.randomUUID();
    publish(ledger);
    awaitPublication(ledger, "FAILED の出版", state -> FAILED.equals(state.status()));
    insertLedger(ledger);

    assertThat(AsTenant.currentOrUnbound()).as("再投入するスレッドのテナントの束縛").isEqualTo("unbound");
    backdate(ledger, 1);
    resubmit(ledger);
    awaitPublication(ledger, "再投入の完了した出版", state -> state.archived() == 1);

    assertThat(entriesInTenantB(ledger)).as("ledger=%s の、イベントのテナントの明細", ledger).isEqualTo(1);
  }

  @Test
  @DisplayName("tenantId を持たない古い出版は、再投入しても ERROR を記録して FAILED に残り、同じ回に後から再投入した出版の完了を妨げない")
  void publicationWithoutTenantStaysFailedWithoutBlockingOthers() {
    final UUID old = UUID.randomUUID();
    final UUID ledger = UUID.randomUUID();
    publish(old);
    publish(ledger);
    awaitPublication(old, "FAILED の出版", state -> FAILED.equals(state.status()));
    awaitPublication(ledger, "FAILED の出版", state -> FAILED.equals(state.status()));
    insertLedger(old);
    insertLedger(ledger);
    // イベントがテナントを運ぶ前に書いた出版の形にする。
    dsl.update(EVENT_PUBLICATION)
        .set(
            EVENT_PUBLICATION.SERIALIZED_EVENT,
            DSL.field(
                "({0}::jsonb - 'tenantId')::text",
                String.class, EVENT_PUBLICATION.SERIALIZED_EVENT))
        .where(EVENT_PUBLICATION.SERIALIZED_EVENT.contains(old.toString()))
        .execute();

    // 古い順に再投入するため、テナントのない出版を先にする。
    backdate(old, 2);
    backdate(ledger, 1);
    resubmit(old, ledger);
    awaitPublication(ledger, "再投入の完了した出版", state -> state.archived() == 1);
    awaitPublication(
        old,
        "attempts 2 の FAILED の出版",
        state -> FAILED.equals(state.status()) && Integer.valueOf(2).equals(state.attempts()));

    assertThat(capturedLogRecords.withScope(ASYNC_ERROR_SCOPE))
        .as("ledger=%s のテナントのない出版の ERROR のログ", old)
        .anySatisfy(log -> {
          assertThat(log.getSeverity()).isEqualTo(Severity.ERROR);
          assertThat(log.getAttributes().get(AttributeKey.stringKey("exception.type")))
              .isEqualTo(IllegalStateException.class.getName());
          assertThat(log.getAttributes().get(AttributeKey.stringKey("exception.message")))
              .contains(LedgerOpened.class.getName());
        });
    assertThat(entriesInTenantB(old)).as("ledger=%s のテナントのない出版の明細", old).isZero();
  }

  /** テナント B の元帳を開いたイベントを、コミットするトランザクションで出版する。元帳はまだ入れない。 */
  private void publish(final UUID ledger) {
    transactions.executeWithoutResult(
        status -> publisher.publishEvent(new LedgerOpened(ledger, Instant.now(clock), TENANT_B)));
  }

  /** テナント B に元帳を入れる。 */
  private void insertLedger(final UUID ledger) {
    AsModule.run(
        dsl,
        HarnessModule.MODULE,
        TENANT_B,
        tx ->
            TestCommonColumns.runAs(() ->
                tx.insertInto(T_LEDGER)
                    .set(T_LEDGER.PUBLIC_ID, ledger)
                    .set(T_LEDGER.LEDGER_CODE, ledger.toString().substring(0, 20))
                    .set(T_LEDGER.LEDGER_STATUS_TYP, "OPEN")
                    .set(T_LEDGER.BALANCE, 0)
                    .set(TestCommonColumns.at(Instant.now(clock)).forInsert(T_LEDGER))
                    .execute()));
  }

  /** テナント B の、元帳の明細の数。 */
  private int entriesInTenantB(final UUID ledger) {
    return AsModule.call(
        dsl,
        HarnessModule.MODULE,
        TENANT_B,
        tx ->
            tx.fetchCount(
                T_LEDGER_ENTRY.join(T_LEDGER).on(T_LEDGER.LEDGER_ID.eq(T_LEDGER_ENTRY.LEDGER_ID)),
                T_LEDGER.PUBLIC_ID.eq(ledger)));
  }

  /** 出版の時刻を時計より前にして、再投入の対象にし、古い順を決める。 */
  private void backdate(final UUID ledger, final long seconds) {
    dsl.update(EVENT_PUBLICATION)
        .set(
            EVENT_PUBLICATION.PUBLICATION_DATE,
            Instant.now(clock).minus(seconds, ChronoUnit.SECONDS))
        .where(EVENT_PUBLICATION.SERIALIZED_EVENT.contains(ledger.toString()))
        .execute();
  }

  /** 元帳の失敗した出版を、1 回の再投入でまとめて再投入する。 */
  private void resubmit(final UUID... ledgers) {
    final List<UUID> targets = List.of(ledgers);
    failedEventPublications.resubmit(
        ResubmissionOptions.defaults()
            .withFilter(publication ->
                publication.getEvent() instanceof LedgerOpened event
                    && targets.contains(event.ledgerId())));
  }

  /** 元帳の出版の状態が条件を満たすまで待つ。 */
  private void awaitPublication(
      final UUID ledger, final String expectation, final Predicate<PublicationState> done) {
    Awaitility.await("ledger=" + ledger + " の" + expectation)
        .atMost(AWAIT_LIMIT)
        .until(() -> publication(ledger), done::test);
  }

  /** 元帳の出版の、未完了の行の状態と回数、archive の行の数。 */
  private PublicationState publication(final UUID ledger) {
    final String key = ledger.toString();
    final Optional<Record2<String, Integer>> incomplete =
        dsl.select(EVENT_PUBLICATION.STATUS, EVENT_PUBLICATION.COMPLETION_ATTEMPTS)
            .from(EVENT_PUBLICATION)
            .where(EVENT_PUBLICATION.SERIALIZED_EVENT.contains(key))
            .fetchOptional();
    final int archived =
        dsl.fetchCount(
            EVENT_PUBLICATION_ARCHIVE, EVENT_PUBLICATION_ARCHIVE.SERIALIZED_EVENT.contains(key));
    return new PublicationState(
        incomplete.map(Record2::value1).orElse(null),
        incomplete.map(Record2::value2).orElse(null),
        archived);
  }

  /**
   * 元帳の出版の状態。
   *
   * @param status 未完了の行の状態。なければ {@code null}
   * @param attempts 未完了の行の {@code completion_attempts}。なければ {@code null}
   * @param archived archive の行の数
   */
  private record PublicationState(
      @Nullable String status, @Nullable Integer attempts, int archived) {}
}

package com.example.demo.harness.idempotencycheck;

import static com.example.demo.jooq.harness.Harness.T_LEDGER;

import com.example.demo.shared.concurrency.ConflictException;
import com.example.demo.shared.concurrency.Versioned;
import com.example.demo.shared.persistence.AggregateTable;
import com.example.demo.shared.persistence.TableWriter;
import com.example.demo.shared.tenancy.TenantId;
import com.example.demo.shared.tenancy.TenantScoped;
import com.example.demo.testkit.idempotency.ListenerExample;
import java.util.UUID;
import org.jooq.DSLContext;
import org.jooq.Record;
import org.jooq.Records;
import org.springframework.modulith.events.ApplicationModuleListener;

/**
 * 冪等性の検査の自己検査が使う、重複を DB が直列にする操作で判定し、検査を通るべきリスナー。各リスナーは自分の入力例を兼ねる（{@link ListenerExample}）。
 *
 * <p>全件のテストの文脈に載せないため、自己検査だけが {@code @Import} する。
 */
// 入れ子のリスナーを並べる入れ物で、static のメンバーを持たない。private のコンストラクタを置くと
// MissingStaticMethodInNonInstantiatableClass になるため、ユーティリティクラスにしない。
@SuppressWarnings("PMD.InstantiableUtilityClass")
/* package */ final class SerializingProbes {

  /**
   * 元帳をロックを取らずに読み、読んだ版を WHERE に書く {@link TableWriter#update} で状態を遷移させる。
   *
   * <p>同時の 2 回目は、1 回目の行ロックを待ってから 0 件の更新になり、{@link TableWriter#update} が {@code VERSION} の {@link
   * ConflictException} を投げる。その例外だけを catch して読み直し、遷移が済んでいれば処理済みとして終える。0 件の更新は SQL
   * の失敗でないため、トランザクションは続けられる。
   */
  /* package */ static class LockNoUpdateListener implements ListenerProbe {

    /** 元帳の集約。版を比べるのに要る列だけを宣言する。 */
    private static final AggregateTable<Record, UUID, LedgerVersion> LEDGER =
        AggregateTable.of(
            T_LEDGER, T_LEDGER.PUBLIC_ID, LedgerVersion::ledgerId, T_LEDGER.LEDGER_ID);

    /** 行を読み、前提を作る jOOQ のコンテキスト。 */
    private final DSLContext dsl;

    /** 集約を版で更新する shared の入口。 */
    private final TableWriter tableWriter;

    /* package */ LockNoUpdateListener(final DSLContext dsl, final TableWriter tableWriter) {
      this.dsl = dsl;
      this.tableWriter = tableWriter;
    }

    /**
     * 元帳を {@code CLOSED} にする。済んでいれば何もしない。
     *
     * @param event 元帳の行を指すイベント
     */
    // PgmCdAspect が TableWriter の書く *_pgm_cd を束縛するのは public のメソッドだけのため、本番の Listener と同じく public
    // にする。
    @ApplicationModuleListener
    public void on(final LockNoUpdate event) {
      final LedgerVersion read = read(event.ledgerId());
      if (read.closed()) {
        return;
      }
      try {
        tableWriter.update(
            LEDGER,
            read,
            set ->
                set.set(T_LEDGER.BALANCE, T_LEDGER.BALANCE.plus(1))
                    .set(T_LEDGER.LEDGER_STATUS_TYP, ProbeLedgers.CLOSED));
      } catch (ConflictException e) {
        if (e.kind() != ConflictException.Kind.VERSION || !read(event.ledgerId()).closed()) {
          throw e;
        }
      }
    }

    private LedgerVersion read(final UUID ledgerId) {
      return dsl.select(T_LEDGER.PUBLIC_ID, T_LEDGER.LEDGER_STATUS_TYP, T_LEDGER.LOCK_NO)
          .from(T_LEDGER)
          .where(T_LEDGER.PUBLIC_ID.eq(ledgerId))
          .fetchSingle(Records.mapping(LedgerVersion::new));
    }

    @Override
    public Object prepare(final TenantId tenant) {
      return new LockNoUpdate(ProbeLedgers.openLedger(dsl, tenant), tenant);
    }

    /**
     * 読んだ元帳の状態と版。
     *
     * @param ledgerId 元帳の {@code public_id}
     * @param status 元帳の状態
     * @param lockNo 読んだときの {@code lock_no}
     */
    /* package */ record LedgerVersion(UUID ledgerId, String status, long lockNo)
        implements Versioned {

      /** 遷移が済んでいるか。 */
      /* package */ boolean closed() {
        return ProbeLedgers.CLOSED.equals(status);
      }
    }

    /**
     * 元帳の行を指すイベント。
     *
     * @param ledgerId 元帳の {@code public_id}
     * @param tenantId イベントのテナント
     */
    /* package */ record LockNoUpdate(UUID ledgerId, TenantId tenantId) implements TenantScoped {}
  }

  /** {@code SELECT ... FOR UPDATE} で状態を見てから書く。同時の 2 回目は 1 回目のコミットを待って、変わった状態を見る。 */
  /* package */ static class ForUpdateListener implements ListenerProbe {

    /** 行を読み書きする jOOQ のコンテキスト。 */
    private final DSLContext dsl;

    /* package */ ForUpdateListener(final DSLContext dsl) {
      this.dsl = dsl;
    }

    @ApplicationModuleListener
    /* package */ void on(final ForUpdate event) {
      ProbeLedgers.addOneIfOpen(dsl, event.ledgerId(), true);
    }

    @Override
    public Object prepare(final TenantId tenant) {
      return new ForUpdate(ProbeLedgers.openLedger(dsl, tenant), tenant);
    }

    /**
     * 元帳の行を指すイベント。
     *
     * @param ledgerId 元帳の {@code public_id}
     * @param tenantId イベントのテナント
     */
    /* package */ record ForUpdate(UUID ledgerId, TenantId tenantId) implements TenantScoped {}
  }

  /** INSERT ... ON CONFLICT DO NOTHING で入れる。2 回目は何も入れない。 */
  /* package */ static class OnConflictListener implements ListenerProbe {

    /** 行を書く jOOQ のコンテキスト。 */
    private final DSLContext dsl;

    /* package */ OnConflictListener(final DSLContext dsl) {
      this.dsl = dsl;
    }

    @ApplicationModuleListener
    /* package */ void on(final OnConflict event) {
      ProbeLedgers.insertClosedIfAbsent(dsl, event.ledgerId());
    }

    @Override
    public Object prepare(final TenantId tenant) {
      return new OnConflict(UUID.randomUUID(), tenant);
    }

    /**
     * 入れる元帳を指すイベント。
     *
     * @param ledgerId 元帳の {@code public_id}
     * @param tenantId イベントのテナント
     */
    /* package */ record OnConflict(UUID ledgerId, TenantId tenantId) implements TenantScoped {}
  }
}

package com.example.demo.jooq.harness;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.jooq.DataType;
import org.jooq.JSONB;
import org.jooq.Record;
import org.jooq.Table;
import org.jooq.TableField;
import org.jooq.impl.DSL;
import org.jooq.impl.SQLDataType;
import org.jooq.impl.SchemaImpl;
import org.jooq.impl.TableImpl;

/**
 * テスト専用の harness モジュールのスキーマと表。jOOQ の生成クラスを模して手で書く。
 *
 * <p>表は {@code backend/src/test/resources/db/harness/changesets} の changeset と同じ形にする。{@code
 * SchemaInspectionTest} が、表、カラム、型、NULL の可否をテストの DB と突き合わせる。本番の jOOQ の生成物には入れないため、本番のカタログ（{@code
 * DefaultCatalog}）には載らない。
 */
public final class Harness extends SchemaImpl {

  private static final long serialVersionUID = 1L;

  /** スキーマのインスタンス。表より先に作る。 */
  public static final Harness HARNESS = new Harness();

  /** 元帳。 */
  public static final TLedger T_LEDGER = new TLedger();

  /** 元帳明細。 */
  public static final TLedgerEntry T_LEDGER_ENTRY = new TLedgerEntry();

  /** 元帳明細履歴。 */
  public static final HLedgerEntry H_LEDGER_ENTRY = new HLedgerEntry();

  /** 冪等性キー。 */
  public static final TIdempotencyKey T_IDEMPOTENCY_KEY = new TIdempotencyKey();

  private Harness() {
    super(DSL.name("harness"), null);
  }

  @Override
  public List<Table<?>> getTables() {
    return List.of(T_LEDGER, T_LEDGER_ENTRY, H_LEDGER_ENTRY, T_IDEMPOTENCY_KEY);
  }

  /** 業務の表の共通カラムを持つ表。 */
  public abstract static class HarnessTable extends TableImpl<Record> {

    private static final long serialVersionUID = 1L;

    /** テナント公開ID。既定値はトランザクションのテナントである。 */
    public final TableField<Record, UUID> TENANT_PUBLIC_ID =
        notNull("tenant_public_id", SQLDataType.UUID);

    /** 作成日時。 */
    public final TableField<Record, Instant> CREATED_AT =
        notNull("created_at", SQLDataType.INSTANT);

    /** 作成者。 */
    public final TableField<Record, String> CREATED_BY =
        notNull("created_by", SQLDataType.VARCHAR(64));

    /** 作成プログラムコード。 */
    public final TableField<Record, String> CREATED_PGM_CD =
        notNull("created_pgm_cd", SQLDataType.VARCHAR(64));

    /** 作成トレースID。 */
    public final TableField<Record, String> CREATED_TX_ID =
        notNull("created_tx_id", SQLDataType.VARCHAR(32));

    /** 更新日時。 */
    public final TableField<Record, Instant> UPDATED_AT =
        notNull("updated_at", SQLDataType.INSTANT);

    /** 更新者。 */
    public final TableField<Record, String> UPDATED_BY =
        notNull("updated_by", SQLDataType.VARCHAR(64));

    /** 更新プログラムコード。 */
    public final TableField<Record, String> UPDATED_PGM_CD =
        notNull("updated_pgm_cd", SQLDataType.VARCHAR(64));

    /** 更新トレースID。 */
    public final TableField<Record, String> UPDATED_TX_ID =
        notNull("updated_tx_id", SQLDataType.VARCHAR(32));

    /** ロック番号。 */
    public final TableField<Record, Long> LOCK_NO = notNull("lock_no", SQLDataType.BIGINT);

    /** データパッチ日時。 */
    public final TableField<Record, Instant> PATCHED_AT =
        createField(DSL.name("patched_at"), SQLDataType.INSTANT, this, "");

    /** データパッチ作業者。 */
    public final TableField<Record, String> PATCHED_BY =
        createField(DSL.name("patched_by"), SQLDataType.VARCHAR(64), this, "");

    /** データパッチ課題番号。 */
    public final TableField<Record, Integer> PATCHED_ID =
        createField(DSL.name("patched_id"), SQLDataType.INTEGER, this, "");

    /* package */ HarnessTable(final String name) {
      super(DSL.name(name), HARNESS);
    }

    /** NULL を許さないカラムを作る。 */
    /* package */ final <T> TableField<Record, T> notNull(
        final String name, final DataType<T> type) {
      return createField(DSL.name(name), type.nullable(false), this, "");
    }

    /** 主キーの ID のカラムを作る。 */
    /* package */ final TableField<Record, Long> identity(final String name) {
      return createField(
          DSL.name(name), SQLDataType.BIGINT.nullable(false).generatedAlwaysAsIdentity(), this, "");
    }
  }

  /** 元帳。集約のルートで、明細を子に持つ。 */
  public static final class TLedger extends HarnessTable {

    private static final long serialVersionUID = 1L;

    /** 元帳ID。 */
    public final TableField<Record, Long> LEDGER_ID = identity("ledger_id");

    /** 元帳公開ID。 */
    public final TableField<Record, UUID> PUBLIC_ID = notNull("public_id", SQLDataType.UUID);

    /** 元帳コード。テナントの中で一意である。 */
    public final TableField<Record, String> LEDGER_CODE =
        notNull("ledger_code", SQLDataType.VARCHAR(20));

    /** 元帳状態区分。 */
    public final TableField<Record, String> LEDGER_STATUS_TYP =
        notNull("ledger_status_typ", SQLDataType.VARCHAR(20));

    /** 残高。 */
    public final TableField<Record, Integer> BALANCE = notNull("balance", SQLDataType.INTEGER);

    private TLedger() {
      super("t_ledger");
    }
  }

  /** 元帳明細。{@code (tenant_public_id, ledger_id)} で元帳を指す。 */
  public static final class TLedgerEntry extends HarnessTable {

    private static final long serialVersionUID = 1L;

    /** 元帳明細ID。 */
    public final TableField<Record, Long> LEDGER_ENTRY_ID = identity("ledger_entry_id");

    /** 元帳ID。 */
    public final TableField<Record, Long> LEDGER_ID = notNull("ledger_id", SQLDataType.BIGINT);

    /** 明細番号。 */
    public final TableField<Record, Integer> ENTRY_NO = notNull("entry_no", SQLDataType.INTEGER);

    private TLedgerEntry() {
      super("t_ledger_entry");
    }
  }

  /** 元帳明細履歴。削除する前の元帳明細の行を写す。 */
  public static final class HLedgerEntry extends HarnessTable {

    private static final long serialVersionUID = 1L;

    /** 元帳明細履歴ID。 */
    public final TableField<Record, Long> LEDGER_ENTRY_HISTORY_ID =
        identity("ledger_entry_history_id");

    /** 元帳明細ID。 */
    public final TableField<Record, Long> LEDGER_ENTRY_ID =
        notNull("ledger_entry_id", SQLDataType.BIGINT);

    /** 元帳ID。 */
    public final TableField<Record, Long> LEDGER_ID = notNull("ledger_id", SQLDataType.BIGINT);

    /** 明細番号。 */
    public final TableField<Record, Integer> ENTRY_NO = notNull("entry_no", SQLDataType.INTEGER);

    /** 退避日時。 */
    public final TableField<Record, Instant> ARCHIVED_AT =
        notNull("archived_at", SQLDataType.INSTANT);

    /** 退避者。 */
    public final TableField<Record, String> ARCHIVED_BY =
        notNull("archived_by", SQLDataType.VARCHAR(64));

    /** 退避プログラムコード。 */
    public final TableField<Record, String> ARCHIVED_PGM_CD =
        notNull("archived_pgm_cd", SQLDataType.VARCHAR(64));

    /** 退避トレースID。 */
    public final TableField<Record, String> ARCHIVED_TX_ID =
        notNull("archived_tx_id", SQLDataType.VARCHAR(32));

    private HLedgerEntry() {
      super("h_ledger_entry");
    }
  }

  /** 冪等性キー。業務のモジュールのキーの表と同じ形である（ADR-126）。 */
  public static final class TIdempotencyKey extends HarnessTable {

    private static final long serialVersionUID = 1L;

    /** 冪等性キーID。 */
    public final TableField<Record, Long> IDEMPOTENCY_KEY_ID = identity("idempotency_key_id");

    /** 利用者公開ID。 */
    public final TableField<Record, UUID> USER_PUBLIC_ID =
        notNull("user_public_id", SQLDataType.UUID);

    /** 冪等性キー。 */
    public final TableField<Record, UUID> IDEMPOTENCY_KEY =
        notNull("idempotency_key", SQLDataType.UUID);

    /** ペイロードのハッシュ。 */
    public final TableField<Record, byte[]> PAYLOAD_HASH =
        notNull("payload_hash", SQLDataType.BLOB);

    /** 保存した Result。 */
    public final TableField<Record, JSONB> RESULT_JSON =
        createField(DSL.name("result_json"), SQLDataType.JSONB, this, "");

    /** 期限日時。 */
    public final TableField<Record, Instant> EXPIRES_AT =
        notNull("expires_at", SQLDataType.INSTANT);

    private TIdempotencyKey() {
      super("t_idempotency_key");
    }
  }
}

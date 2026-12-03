package com.example.demo.persistence.conventions;

import static com.example.demo.persistence.conventions.CatalogRows.BIGINT;
import static com.example.demo.persistence.conventions.CatalogRows.BTREE;
import static com.example.demo.persistence.conventions.CatalogRows.ITEM;
import static com.example.demo.persistence.conventions.CatalogRows.ITEM_ID;
import static com.example.demo.persistence.conventions.CatalogRows.MODULITH;
import static com.example.demo.persistence.conventions.CatalogRows.TABLE;
import static com.example.demo.persistence.conventions.CatalogRows.UUID;
import static com.example.demo.persistence.conventions.CatalogRows.index;
import static com.example.demo.persistence.conventions.CatalogRows.keys;
import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.persistence.conventions.CatalogSnapshot.ColumnRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.ConstraintRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.IndexRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.LogicalName;
import com.example.demo.persistence.conventions.CatalogSnapshot.Origin;
import com.example.demo.persistence.conventions.CatalogSnapshot.RelationRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.TriggerRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.TypeRow;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/**
 * 業務テーブルの制約、インデックス、主キー、カラムの規則（{@link SchemaTableConventions}）を、違反を含む行のデータで検証する。
 *
 * <p>DBに接続しない。各テストは違反の規則の記号と対象を、{@code 規則 対象}のキーの集合で確かめる。
 */
// 共有の行と定数（CatalogRows）を static import で読む。
@SuppressWarnings("PMD.TooManyStaticImports")
class SchemaTableConventionsTest {

  /** Liquibaseの管理テーブルのスキーマ。 */
  private static final String LIQUIBASE = "liquibase";

  /** integerの型名。 */
  private static final String INTEGER = "integer";

  /** トリガー名。 */
  private static final String TRIGGER = "trg";

  /** トリガーと制約。 */
  /* package */ @Nested
  class ConstraintRulesTest {

    @Test
    @DisplayName("O2：業務テーブルのトリガーを拒否する")
    void rejectsTriggers() {
      assertThat(
              keys(SchemaTableConventions.triggers(List.of(new TriggerRow(ITEM, TABLE, TRIGGER)))))
          .containsExactly("O2 item.m_item.trg");
    }

    @Test
    @DisplayName("K2、K3：CHECKとユニークの制約を拒否し、外部キーはこの規則で判定しない")
    void rejectsCheckAndUniqueConstraints() {
      final List<ConstraintRow> rows =
          List.of(
              new ConstraintRow(ITEM, TABLE, "fk_x", "f", ITEM),
              new ConstraintRow(ITEM, TABLE, "chk_x", "c", null),
              new ConstraintRow(ITEM, TABLE, "uq_x", "u", null));

      assertThat(keys(SchemaTableConventions.constraints(rows)))
          .as("制約: %s", rows)
          .containsExactlyInAnyOrder("K2 item.chk_x", "K3 item.uq_x");
    }

    @Test
    @DisplayName("K2：PG18のNOT NULL制約（contype='n'）をCHECKとみなさない")
    void ignoresNotNullConstraints() {
      assertThat(
              SchemaTableConventions.constraints(
                  List.of(new ConstraintRow(ITEM, TABLE, "m_item_x_not_null", "n", null))))
          .isEmpty();
    }

    @Test
    @DisplayName("modulithとliquibaseのトリガーと制約を判定しない")
    void ignoresFrameworkSchemas() {
      assertThat(
              SchemaTableConventions.constraints(
                  List.of(
                      new ConstraintRow(MODULITH, TABLE, "fk_x", "f", MODULITH),
                      new ConstraintRow(LIQUIBASE, TABLE, "chk_x", "c", null))))
          .isEmpty();
      assertThat(
              SchemaTableConventions.triggers(
                  List.of(
                      new TriggerRow(MODULITH, TABLE, TRIGGER),
                      new TriggerRow(LIQUIBASE, TABLE, TRIGGER))))
          .isEmpty();
    }
  }

  /** インデックスと主キー。 */
  /* package */ @Nested
  class IndexRulesTest {

    @Test
    @DisplayName("K7：btree以外のインデックスを拒否する")
    void rejectsNonBtreeIndexes() {
      assertThat(keys(SchemaTableConventions.indexes(List.of(index(ITEM, "hash", false, 1, 1)))))
          .containsExactly("K7 item.idx_1_m_item");
    }

    @Test
    @DisplayName("K7：排他制約のGiSTだけを受け入れる")
    void acceptsGistOnlyForExclusionConstraints() {
      final IndexRow exclusion =
          new IndexRow(
              ITEM,
              TABLE,
              "ex_m_item",
              "gist",
              false,
              2,
              2,
              false,
              false,
              true,
              false,
              null,
              List.of());
      final IndexRow plainGist =
          new IndexRow(
              ITEM,
              TABLE,
              "idx_2_m_item",
              "gist",
              false,
              1,
              1,
              false,
              false,
              false,
              false,
              null,
              List.of());

      assertThat(keys(SchemaTableConventions.indexes(List.of(exclusion, plainGist))))
          .containsExactly("K7 item.idx_2_m_item");
    }

    @Test
    @DisplayName("K8：式インデックスを拒否する")
    void rejectsExpressionIndexes() {
      final IndexRow row =
          new IndexRow(
              ITEM,
              TABLE,
              "idx_1_m_item",
              BTREE,
              false,
              1,
              1,
              true,
              false,
              false,
              false,
              null,
              List.of());

      assertThat(keys(SchemaTableConventions.indexes(List.of(row))))
          .containsExactly("K8 item.idx_1_m_item");
    }

    @Test
    @DisplayName("K9：部分インデックスとINCLUDE付きインデックスを拒否する")
    void rejectsPartialAndIncludeIndexes() {
      final IndexRow partial =
          new IndexRow(
              ITEM,
              TABLE,
              "idx_2_m_item",
              BTREE,
              false,
              1,
              1,
              false,
              true,
              false,
              false,
              null,
              List.of());
      final IndexRow include = index(ITEM, BTREE, false, 1, 2);

      assertThat(keys(SchemaTableConventions.indexes(List.of(partial, include))))
          .as("部分インデックス: %s、INCLUDE: %s", partial, include)
          .containsExactlyInAnyOrder("K9 item.idx_2_m_item", "K9 item.idx_1_m_item");
    }

    @Test
    @DisplayName("P1：複合主キーを拒否する")
    void rejectsCompositePrimaryKeys() {
      assertThat(keys(SchemaTableConventions.indexes(List.of(index(ITEM, BTREE, true, 2, 2)))))
          .containsExactly("P1 item.idx_1_m_item");
    }

    @Test
    @DisplayName("P2：主キーのないテーブルを拒否し、ビューは判定しない")
    void rejectsTablesWithoutPrimaryKey() {
      final List<RelationRow> rows =
          List.of(relation(ITEM, "r", false, null), relation(ITEM, "v", false, null));

      assertThat(keys(SchemaTableConventions.primaryKeys(rows)))
          .as("テーブルとビュー: %s", rows)
          .containsExactly("P2 item.m_item");
    }

    @Test
    @DisplayName("modulithとliquibaseのインデックスとテーブルを判定しない")
    void ignoresFrameworkSchemas() {
      assertThat(
              SchemaTableConventions.indexes(
                  List.of(
                      index(MODULITH, "hash", true, 2, 3), index(LIQUIBASE, "gin", false, 1, 1))))
          .isEmpty();
      assertThat(
              SchemaTableConventions.primaryKeys(
                  List.of(
                      relation(MODULITH, "r", false, null), relation(LIQUIBASE, "r", false, null))))
          .isEmpty();
    }
  }

  /** カラムと型。 */
  /* package */ @Nested
  class ColumnRulesTest {

    @Test
    @DisplayName("T1：serialとbigserial（nextvalの既定値）を拒否する")
    void rejectsSerialColumns() {
      final ColumnRow row =
          column(ITEM, BIGINT, "b", "", "", "nextval('item.m_item_seq'::regclass)");

      assertThat(keys(SchemaTableConventions.columns(List.of(row))))
          .containsExactly("T1 item.m_item.item_id");
    }

    @Test
    @DisplayName("T2：BY DEFAULTのIDENTITYを拒否する")
    void rejectsIdentityByDefault() {
      assertThat(
              keys(
                  SchemaTableConventions.columns(
                      List.of(column(ITEM, BIGINT, "b", "d", "", null)))))
          .containsExactly("T2 item.m_item.item_id");
    }

    @Test
    @DisplayName("T2：ALWAYSのIDENTITYはbigintだけを受け入れる")
    void acceptsIdentityAlwaysOnlyForBigint() {
      assertThat(SchemaTableConventions.columns(List.of(column(ITEM, BIGINT, "b", "a", "", null))))
          .as(BIGINT)
          .isEmpty();
      assertThat(
              keys(
                  SchemaTableConventions.columns(
                      List.of(column(ITEM, INTEGER, "b", "a", "", null)))))
          .as(INTEGER)
          .containsExactly("T2 item.m_item.item_id");
    }

    @Test
    @DisplayName("T11：生成列を拒否する")
    void rejectsGeneratedColumns() {
      assertThat(
              keys(
                  SchemaTableConventions.columns(
                      List.of(column(ITEM, BIGINT, "b", "", "s", null)))))
          .containsExactly("T11 item.m_item.item_id");
    }

    @Test
    @DisplayName("T10：oidのカラムとラージオブジェクトの存在を拒否する")
    void rejectsLargeObjects() {
      assertThat(
              keys(
                  SchemaConventions.largeObjects(
                      List.of(column(ITEM, "oid", "b", "", "", null)), 0)))
          .as("oidのカラム")
          .containsExactly("T10 item.m_item.item_id");
      assertThat(keys(SchemaConventions.largeObjects(List.of(), 1)))
          .as("pg_largeobject_metadataが1件")
          .containsExactly("T10 pg_largeobject_metadata");
    }

    @Test
    @DisplayName("T12：DOMAINとENUMの定義と使用を拒否する")
    void rejectsDomainsAndEnums() {
      final List<TypeRow> types = List.of(new TypeRow(ITEM, "item_status", "e"));
      final List<ColumnRow> columns = List.of(column(ITEM, "item.code", "d", "", "", null));

      assertThat(keys(SchemaConventions.userDefinedTypes(types, columns)))
          .as("型: %s、カラム: %s", types, columns)
          .containsExactlyInAnyOrder("T12 item.item_status", "T12 item.m_item.item_id");
    }

    @Test
    @DisplayName("modulithとliquibaseのカラムと型を判定しない")
    void ignoresFrameworkSchemas() {
      final List<ColumnRow> columns =
          List.of(
              column(MODULITH, "oid", "d", "d", "s", "nextval('x'::regclass)"),
              column(LIQUIBASE, INTEGER, "e", "a", "s", null));

      assertThat(SchemaTableConventions.columns(columns)).as("カラム").isEmpty();
      assertThat(SchemaConventions.largeObjects(columns, 0)).as("ラージオブジェクト").isEmpty();
      assertThat(
              SchemaConventions.userDefinedTypes(
                  List.of(new TypeRow(MODULITH, "x", "d"), new TypeRow(LIQUIBASE, "y", "e")),
                  columns))
          .as("独自型")
          .isEmpty();
    }
  }

  /** NOT NULLでないカラム。 */
  /* package */ @Nested
  class NullableColumnRuleTest {

    @Test
    @DisplayName("T14：NOT NULLでないカラムを拒否する")
    void rejectsNullableColumn() {
      assertThat(
              keys(SchemaTableConventions.nullableColumns(List.of(column(ITEM, "memo", "text")))))
          .containsExactly("T14 item.m_item.memo");
    }

    @Test
    @DisplayName("T14：NOT NULLのカラムと、NULLを許す共通カラムを許可する")
    void allowsNotNullAndPatchedColumns() {
      final List<ColumnRow> rows =
          List.of(
              new ColumnRow(ITEM, TABLE, "memo", "text", "b", "", "", null, true),
              column(ITEM, "patched_at", "timestamptz"),
              column(ITEM, "patched_by", "varchar(64)"),
              column(ITEM, "patched_id", INTEGER));

      assertThat(SchemaTableConventions.nullableColumns(rows)).isEmpty();
    }

    @Test
    @DisplayName("T14：業務スキーマの外のカラムと、パーティションの子のカラムを判定しない")
    void skipsFrameworkSchemasAndPartitionChildren() {
      final ColumnRow partitionChild =
          new ColumnRow(
              ITEM,
              "m_item_p1",
              "memo",
              "text",
              "b",
              "",
              "",
              null,
              false,
              new LogicalName("", Origin.PARTITION_CHILD));

      assertThat(
              SchemaTableConventions.nullableColumns(
                  List.of(
                      column(MODULITH, "status", "text"),
                      column(LIQUIBASE, "status", "text"),
                      partitionChild)))
          .isEmpty();
    }
  }

  /** uuid カラムの DEFAULT。 */
  /* package */ @Nested
  class UuidDefaultRuleTest {

    @Test
    @DisplayName("T13：uuidのDEFAULTにuuidv7()を使うと拒否する")
    void rejectsUuidDefaultedByUuidv7() {
      assertThat(
              keys(
                  SchemaTableConventions.columns(
                      List.of(column(ITEM, UUID, "b", "", "", "uuidv7()")))))
          .containsExactly("T13 item.m_item.item_id");
    }

    @Test
    @DisplayName("T13：uuidのDEFAULTにgen_random_uuid()を使うと拒否する")
    void rejectsUuidDefaultedByGenRandomUuid() {
      assertThat(
              keys(
                  SchemaTableConventions.columns(
                      List.of(column(ITEM, UUID, "b", "", "", "gen_random_uuid()")))))
          .containsExactly("T13 item.m_item.item_id");
    }

    @Test
    @DisplayName("T13：DEFAULTのないuuidを許可する")
    void acceptsUuidWithoutDefault() {
      assertThat(
              keys(SchemaTableConventions.columns(List.of(column(ITEM, UUID, "b", "", "", null)))))
          .isEmpty();
    }

    @Test
    @DisplayName("T13：uuid以外のDEFAULTを許可する")
    void acceptsNonUuidColumnWithDefault() {
      assertThat(
              keys(
                  SchemaTableConventions.columns(
                      List.of(
                          column(
                              ITEM,
                              "character varying(10)",
                              "b",
                              "",
                              "",
                              "''::character varying")))))
          .isEmpty();
    }

    @Test
    @DisplayName("T13：テナントの列の、トランザクションのテナントを入れるDEFAULTだけを許可する")
    void acceptsOnlyTenantColumnDefaultedByCurrentTenant() {
      final String tenantDefault = TenantIsolation.CATALOG_TENANT_DEFAULT;

      assertThat(
              keys(
                  SchemaTableConventions.columns(
                      List.of(
                          new ColumnRow(
                              ITEM, TABLE, "tenant_public_id", UUID, "b", "", "", tenantDefault),
                          new ColumnRow(ITEM, TABLE, "public_id", UUID, "b", "", "", tenantDefault),
                          new ColumnRow(
                              ITEM,
                              TABLE,
                              "tenant_public_id",
                              UUID,
                              "b",
                              "",
                              "",
                              "gen_random_uuid()")))))
          .containsExactlyInAnyOrder(
              "T13 item.m_item.public_id", "T13 item.m_item.tenant_public_id");
    }

    @Test
    @DisplayName("T13：RLSの外のスキーマでは、テナントの列のトランザクションのテナントを入れるDEFAULTも、文で書くよう促して拒否する")
    void rejectsTenantColumnDefaultOutsideRowLevelSecurity() {
      assertThat(
              SchemaTableConventions.columns(
                  List.of(
                      new ColumnRow(
                          "tenancy",
                          "t_idempotency_key",
                          "tenant_public_id",
                          UUID,
                          "b",
                          "",
                          "",
                          TenantIsolation.CATALOG_TENANT_DEFAULT))))
          .singleElement()
          .satisfies(violation -> {
            assertThat(violation.key()).isEqualTo("T13 tenancy.t_idempotency_key.tenant_public_id");
            assertThat(violation.detail())
                .startsWith("RLSの外のスキーマでは、tenant_public_idのDEFAULT")
                .contains("文で値を書く", "docs/database/postgresql-multitenancy.md")
                .doesNotContain("nextId()");
          });
    }

    @Test
    @DisplayName("T13：イベント出版テーブルのuuidはDEFAULTの有無を問わず対象外にする")
    void ignoresEventPublicationUuidColumns() {
      assertThat(
              SchemaTableConventions.columns(
                  List.of(
                      new ColumnRow(
                          MODULITH,
                          "event_publication",
                          "id",
                          "uuid",
                          "b",
                          "",
                          "",
                          "gen_random_uuid()"),
                      new ColumnRow(
                          MODULITH, "event_publication_archive", "id", UUID, "b", "", "", null))))
          .isEmpty();
    }
  }

  /** 主キーと外に出す ID。 */
  /* package */ @Nested
  class PublicIdRulesTest {

    @Test
    @DisplayName("P3：別のモジュールの行を指す列は、uuidの<対象>_public_idだけを受け入れる")
    void rejectsReferencesToOtherModulesExceptUuidPublicIds() {
      final List<ColumnRow> columns =
          List.of(
              column(ITEM, ITEM_ID, BIGINT),
              column(ITEM, "public_id", UUID),
              column(ITEM, "order_public_id", UUID),
              column(ITEM, "created_tx_id", "character varying(32)"),
              column(ITEM, "patched_id", INTEGER),
              column(ITEM, "item_code", "character varying(20)"),
              column(ITEM, "order_id", BIGINT),
              column(ITEM, "customer_id", UUID),
              column(ITEM, "product_public_id", BIGINT),
              column(ITEM, "legacy_public_id", "character varying(36)"));

      assertThat(
              keys(
                  SchemaTableConventions.references(
                      List.of(relation(ITEM, "r", true, null)), columns)))
          .as("カラム: %s", columns)
          .containsExactlyInAnyOrder(
              "P3 item.m_item.order_id",
              "P3 item.m_item.customer_id",
              "P3 item.m_item.product_public_id",
              "P3 item.m_item.legacy_public_id");
    }

    @Test
    @DisplayName("P3：履歴の表（h_）の archived_tx_id は、行を指さない列として受け入れ、ほかの表では拒否する")
    void acceptsArchivedTraceIdOnlyInHistoryTables() {
      final String varchar = "character varying(32)";
      final ColumnRow history =
          new ColumnRow(ITEM, "h_item", "archived_tx_id", varchar, "b", "", "", null);

      assertThat(
              SchemaTableConventions.references(
                  List.of(relation(ITEM, "r", true, null)), List.of(history)))
          .isEmpty();
      assertThat(
              keys(
                  SchemaTableConventions.references(
                      List.of(relation(ITEM, "r", true, null)),
                      List.of(column(ITEM, "archived_tx_id", varchar)))))
          .containsExactly("P3 item.m_item.archived_tx_id");
    }

    @Test
    @DisplayName("P3：別のスキーマの主キーと同じ名前の列を、同じモジュールの参照とみなさない")
    void rejectsColumnsNamedAfterAnotherSchemasPrimaryKey() {
      assertThat(
              keys(
                  SchemaTableConventions.references(
                      List.of(relation("other", "r", true, null)),
                      List.of(column(ITEM, ITEM_ID, BIGINT)))))
          .containsExactly("P3 item.m_item.item_id");
    }

    @Test
    @DisplayName("P4：スキーマをまたぐ外部キーを拒否し、同じスキーマの外部キーは判定しない")
    void rejectsCrossSchemaForeignKeys() {
      final List<ConstraintRow> rows =
          List.of(
              new ConstraintRow(ITEM, TABLE, "fk_m_item_order", "f", "ordering"),
              new ConstraintRow(ITEM, TABLE, "fk_m_item_parent", "f", ITEM),
              new ConstraintRow(ITEM, TABLE, "pk_m_item", "p", null));

      assertThat(keys(SchemaTableConventions.crossSchemaForeignKeys(rows)))
          .as("制約: %s", rows)
          .containsExactly("P4 item.fk_m_item_order");
    }

    @Test
    @DisplayName("modulithとliquibaseの列と外部キーを判定しない")
    void ignoresFrameworkSchemas() {
      assertThat(
              SchemaTableConventions.references(
                  List.of(), List.of(column(MODULITH, "listener_id", BIGINT))))
          .as("列")
          .isEmpty();
      assertThat(
              SchemaTableConventions.crossSchemaForeignKeys(
                  List.of(new ConstraintRow(LIQUIBASE, TABLE, "fk_x", "f", ITEM))))
          .as("外部キー")
          .isEmpty();
    }
  }

  private static RelationRow relation(
      final String schema, final String relkind, final boolean hasPrimaryKey, final String parent) {
    return new RelationRow(schema, TABLE, relkind, hasPrimaryKey ? ITEM_ID : null, parent);
  }

  private static ColumnRow column(final String schema, final String name, final String typeName) {
    return new ColumnRow(schema, TABLE, name, typeName, "b", "", "", null);
  }

  private static ColumnRow column(
      final String schema,
      final String typeName,
      final String typeKind,
      final String identity,
      final String generated,
      final String defaultExpression) {
    return new ColumnRow(
        schema, TABLE, ITEM_ID, typeName, typeKind, identity, generated, defaultExpression);
  }
}

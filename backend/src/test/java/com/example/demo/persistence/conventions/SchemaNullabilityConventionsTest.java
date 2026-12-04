package com.example.demo.persistence.conventions;

import static com.example.demo.persistence.conventions.CatalogRows.ITEM;
import static com.example.demo.persistence.conventions.CatalogRows.MODULITH;
import static com.example.demo.persistence.conventions.CatalogRows.TABLE;
import static com.example.demo.persistence.conventions.CatalogRows.keys;
import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.persistence.conventions.CatalogSnapshot.ColumnRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.LogicalName;
import com.example.demo.persistence.conventions.CatalogSnapshot.Origin;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** NOT NULLの規則（{@link SchemaNullabilityConventions}）を、違反を含む行のデータで検証する。 */
// 共有の行と定数（CatalogRows）を static import で読む。
@SuppressWarnings("PMD.TooManyStaticImports")
class SchemaNullabilityConventionsTest {

  /** textの型名。 */
  private static final String TEXT = "text";

  /** liquibaseのスキーマ。 */
  private static final String LIQUIBASE = "liquibase";

  @Test
  @DisplayName("T14：NOT NULLでないカラムを拒否する")
  void rejectsNullableColumn() {
    assertThat(
            keys(SchemaNullabilityConventions.nullableColumns(List.of(column(ITEM, "memo", TEXT)))))
        .containsExactly("T14 item.m_item.memo");
  }

  @Test
  @DisplayName("T14：複合の外部キーの、どちらの列にもNULLを許す表を拒否する")
  void rejectsNullableForeignKeyColumns() {
    final List<ColumnRow> foreignKeyColumns =
        List.of(column(ITEM, "tenant_public_id", "uuid"), column(ITEM, "order_id", "bigint"));

    assertThat(keys(SchemaNullabilityConventions.nullableColumns(foreignKeyColumns)))
        .containsExactlyInAnyOrder("T14 item.m_item.tenant_public_id", "T14 item.m_item.order_id");
  }

  @Test
  @DisplayName("T14：NOT NULLのカラムと、NULLを許す共通カラムを許可する")
  void allowsNotNullAndPatchedColumns() {
    final List<ColumnRow> rows =
        List.of(
            new ColumnRow(ITEM, TABLE, "memo", TEXT, "b", "", "", null, true),
            column(ITEM, "patched_at", "timestamptz"),
            column(ITEM, "patched_by", "varchar(64)"),
            column(ITEM, "patched_id", "integer"));

    assertThat(SchemaNullabilityConventions.nullableColumns(rows)).isEmpty();
  }

  @Test
  @DisplayName("T14：業務スキーマの外のカラムと、パーティションの子のカラムを判定しない")
  void skipsFrameworkSchemasAndPartitionChildren() {
    final ColumnRow partitionChild =
        new ColumnRow(
            ITEM,
            "m_item_p1",
            "memo",
            TEXT,
            "b",
            "",
            "",
            null,
            false,
            new LogicalName("", Origin.PARTITION_CHILD));

    assertThat(
            SchemaNullabilityConventions.nullableColumns(
                List.of(
                    column(MODULITH, "status", TEXT),
                    column(LIQUIBASE, "status", TEXT),
                    partitionChild)))
        .isEmpty();
  }

  private static ColumnRow column(final String schema, final String name, final String typeName) {
    return new ColumnRow(schema, TABLE, name, typeName, "b", "", "", null);
  }
}

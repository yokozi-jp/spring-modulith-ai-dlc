package com.example.demo.persistence.conventions;

import com.example.demo.persistence.conventions.CatalogSnapshot.ColumnRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.Origin;
import java.util.List;

/**
 * カラムのNOT NULLの規則（T14）を、カタログの行から判定する。
 *
 * <p>DBに接続しない純粋な関数である。{@link SchemaConventions#isBusinessSchema(String)}で業務スキーマの行だけを判定する。
 *
 * <p>T14は、{@link SchemaTableConventions}のメソッドの数がPMDのTooManyMethodsの上限を超えないよう、別のファイルに置く。
 */
final class SchemaNullabilityConventions {

  /** 制約とインデックスの規約の文書。 */
  private static final String CONSTRAINTS_DOC =
      "docs/database/postgresql-constraints-and-indexes.md";

  private SchemaNullabilityConventions() {
    // 静的メソッドだけを持つ。
  }

  /**
   * T14：NOT NULLでないカラム。NULLを許す共通カラムは除く。
   *
   * <p>パーティションの子は、親がNOT NULLでなければ子もNOT NULLにできないため判定しない。
   *
   * <p>NOT VALIDのNOT NULL制約は、既存の行にNULLが残りうるためNOT NULLとみなさない（{@code SchemaCatalog}）。例外は{@link
   * SchemaConventions#ALLOWLIST}に理由を付けて載せる。
   *
   * @param rows カラム
   * @return 違反
   */
  /* package */ static List<ConventionViolation> nullableColumns(final List<ColumnRow> rows) {
    return rows.stream()
        .filter(row -> SchemaConventions.isBusinessSchema(row.schema()))
        .filter(row -> row.logicalName().origin() == Origin.PLAIN)
        .filter(row -> !row.notNull())
        .filter(
            row -> !ChangesetCommonColumnRules.NULLABLE_COMMON_COLUMN_NAMES.contains(row.column()))
        .map(row ->
            new ConventionViolation(
                "T14",
                row.schema() + "." + row.table() + "." + row.column(),
                "カラムをNOT NULLにする。値がないことは区分値で表す。やむを得ないときは許可リストに理由を付けて載せる（" + CONSTRAINTS_DOC + "）。"))
        .toList();
  }
}

package com.example.demo.persistence.conventions;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.FieldSource;

/**
 * Liquibaseのchangesetの静的検査（{@link ChangesetLint}）を、本番のchangesetと違反を含むフィクスチャで検証する。
 *
 * <p>フィクスチャは{@code
 * src/test/resources/conventions/changeset-lint}の下に、1ケース1ディレクトリで置く。違反のケースは、期待する違反のキー（{@code 規則
 * 対象}）の集合と完全に一致することを確かめ、誤検出も失敗にする。
 */
class ChangesetLintTest {

  /** フィクスチャのルート（backendのモジュールルートからの相対パス）。 */
  private static final Path FIXTURES =
      Path.of("src", "test", "resources", "conventions", "changeset-lint");

  /** フィクスチャのファイル名の日時と比べる今の日時。未来の日時の2つのケースは、この1日後の前後に置く。 */
  private static final Clock FIXTURE_CLOCK =
      Clock.fixed(Instant.parse("2026-12-09T00:00:00.123456Z"), ZoneOffset.UTC);

  /** 既存のテーブルにCONCURRENTLYでインデックスを作るSQL。 */
  private static final String CONCURRENT_INDEX =
      "20261208000200-create-idx-1-m-item: CREATE INDEX CONCURRENTLY idx_1_m_item ON item.m_item (item_code);";

  /** {@link #CONCURRENT_INDEX}のrollbackのSQL。 */
  private static final String CONCURRENT_DROP =
      "20261208000200-create-idx-1-m-item: DROP INDEX CONCURRENTLY item.idx_1_m_item;";

  /** テーブルにコメントを付けるSQL。 */
  private static final String COMMENT_SQL =
      "20261208000200-comment-m-item: COMMENT ON TABLE item.m_item IS 'item';";

  /** {@link #COMMENT_SQL}のrollbackのSQL。 */
  private static final String UNCOMMENT_SQL =
      "20261208000200-comment-m-item: COMMENT ON TABLE item.m_item IS NULL;";

  /** createProcedureで作った関数を消すrollbackのSQL。 */
  private static final String DROP_FUNCTION =
      "20261208000200-create-fn-one: DROP FUNCTION item.fn_one();";

  /** 権限の違反のケースが、規則の判定に使うchangesetのid。 */
  private static final String GRANT_CHANGESET = "20261208001200-grant-m-item";

  /** 違反のケースの多くが使うテーブル。 */
  private static final String M_ITEM = "item.m_item";

  /** テーブルとRLSを作るchangesetの、RLSの書き方（S1）の違反のキーの先頭。 */
  private static final String ROW_SECURITY = "S1 20261208000100-create-m-item: ";

  /** テーブルとRLSを作るchangesetの、任意のSQL（M17）の違反のキーの先頭。 */
  private static final String ARBITRARY_SQL = "M17 20261208000100-create-m-item: ";

  /** {@code item.m_item}のRLSの3文が揃わない（S2）違反のキー。 */
  private static final String INCOMPLETE_ROW_SECURITY =
      "S2 20261208000100-create-m-item: item.m_item";

  /** 明細から{@code item.m_item}への外部キーの書き方（K4）の違反のキー。 */
  private static final String ITEM_LINE_FOREIGN_KEY = "K4 item.fk_t_item_line";

  /** 設定がなくてもエラーにしない{@code missing_ok}を使ったポリシー。 */
  private static final String MISSING_OK_POLICY =
      "CREATE POLICY tenant_isolation ON item.m_item AS PERMISSIVE FOR ALL TO PUBLIC"
          + " USING (tenant_public_id = current_setting('app.current_tenant', true)::uuid)";

  /** 対象をPUBLICでなくモジュールのロールにしたポリシー。 */
  private static final String ROLE_POLICY =
      "CREATE POLICY tenant_isolation ON item.m_item AS PERMISSIVE FOR ALL TO item_module"
          + " USING (tenant_public_id = current_setting('app.current_tenant')::uuid)";

  /** RLSの外のスキーマの表に付けたENABLE。 */
  private static final String EXEMPT_ENABLE =
      "ALTER TABLE tenancy.m_item ENABLE ROW LEVEL SECURITY";

  /** RLSの外のスキーマの表に付けたFORCE。 */
  private static final String EXEMPT_FORCE = "ALTER TABLE tenancy.m_item FORCE ROW LEVEL SECURITY";

  /** RLSの外のスキーマの表に付けたポリシー。 */
  private static final String EXEMPT_POLICY =
      "CREATE POLICY tenant_isolation ON tenancy.m_item AS PERMISSIVE FOR ALL TO PUBLIC"
          + " USING (tenant_public_id = current_setting('app.current_tenant')::uuid)";

  /** 違反のないケース。 */
  private static final List<LintCase> VALID_CASES =
      List.of(
          lintCase("conforming-table", List.of()),
          lintCase("work-table-omission-with-comment", List.of()),
          lintCase("expression-index-with-comment", List.of()),
          lintCase(
              "concurrent-index-on-existing-table",
              sqlAllowlist(CONCURRENT_INDEX, CONCURRENT_DROP)),
          lintCase("replay-add-column", List.of()),
          lintCase("modulith-excluded", List.of()),
          lintCase("module-role-privileges", List.of()),
          lintCase("allowlisted-sql", sqlAllowlist(COMMENT_SQL, UNCOMMENT_SQL)),
          lintCase("row-level-security", List.of()),
          lintCase("foreign-keys", List.of()),
          lintCase("future-timestamp-within-slack", List.of()));

  /** 違反のケースと、期待する違反のキー。 */
  private static final List<LintCase> INVALID_CASES =
      List.of(
          lintCase("m13-id-differs-from-file-name", "M13 20261208000100-create-m-item.yaml"),
          lintCase("m14-author-not-system", "M14 20261208000100-create-m-item"),
          lintCase("m15-two-changesets-in-file", "M15 20261208000100-create-m-item.yaml"),
          lintCase("m16-file-name-not-kebab", "M16 20261208000100_Create.yaml"),
          lintCase(
              "m16-duplicate-timestamp", "M16 20261208000100-a.yaml", "M16 20261208000100-b.yaml"),
          lintCase("m16-sequence-prefix", "M16 037-foo.yaml"),
          lintCase("m16-invalid-timestamp", "M16 20261332000000-foo.yaml"),
          lintCase("m16-future-timestamp", "M16 20261210000001-foo.yaml"),
          lintCase("m9-missing-schema-name", "M9 20261208000100-create-m-item"),
          lintCase("m2-tag-with-other-change", "M2 20261208000100-create-m-item"),
          lintCase(
              "m4-sql-without-rollback",
              sqlAllowlist(COMMENT_SQL),
              "M4 20261208000200-comment-m-item"),
          lintCase("m17-sql-not-allowlisted", sqlAllowlist(UNCOMMENT_SQL), "M17 " + COMMENT_SQL),
          lintCase(
              "m17-rollback-sql-not-allowlisted",
              sqlAllowlist(COMMENT_SQL),
              "M17 " + UNCOMMENT_SQL),
          lintCase(
              "m17-sql-file",
              sqlAllowlist(UNCOMMENT_SQL),
              "M17 20261208000200-comment-m-item: sqlFile sql/comment-m-item.sql"),
          lintCase(
              "m6-concurrently-in-transaction",
              sqlAllowlist(CONCURRENT_INDEX, CONCURRENT_DROP),
              "M6 20261208000200-create-idx-1-m-item"),
          lintCase("m12-expression-index-without-comment", "M12 20261208000100-create-m-item"),
          lintCase("g3-public", privilegeViolation("GRANT SELECT ON TABLE item.m_item TO PUBLIC")),
          lintCase(
              "g3-wide-privilege",
              privilegeViolation("GRANT TRUNCATE ON TABLE item.m_item TO item_module")),
          lintCase(
              "g3-regrant",
              privilegeViolation(
                  "GRANT SELECT ON TABLE item.m_item TO item_module WITH GRANT OPTION")),
          lintCase(
              "g3-role-membership",
              privilegeViolation("GRANT \"${appDatabaseUsername}\" TO item_module")),
          lintCase(
              "g3-unknown-role",
              privilegeViolation("GRANT SELECT ON TABLE item.m_item TO someone")),
          lintCase(
              "g3-default-privileges-without-schema",
              privilegeViolation("ALTER DEFAULT PRIVILEGES GRANT SELECT ON TABLES TO item_module"),
              privilegeViolation("ALTER DEFAULT PRIVILEGES REVOKE ALL ON TABLES FROM item_module")),
          lintCase(
              "g3-app-role-on-business-schema",
              privilegeViolation(
                  "GRANT SELECT ON TABLE item.m_item TO \"${appDatabaseUsername}\"")),
          lintCase(
              "g3-app-role-on-second-schema",
              privilegeViolation(
                  "GRANT SELECT ON TABLE modulith.event_publication, item.m_item"
                      + " TO \"${appDatabaseUsername}\"")),
          lintCase(
              "g3-app-role-on-unqualified-table",
              privilegeViolation("GRANT SELECT ON TABLE m_item TO \"${appDatabaseUsername}\"")),
          lintCase(
              "g3-function-privilege",
              privilegeViolation("GRANT EXECUTE ON FUNCTION item.fn_one() TO item_module")),
          lintCase(
              "g3-database-privilege",
              privilegeViolation("GRANT CONNECT ON DATABASE demo TO item_module")),
          lintCase(
              "g3-sequence-privilege",
              privilegeViolation("GRANT USAGE ON ALL SEQUENCES IN SCHEMA item TO item_module")),
          lintCase(
              "g3-default-sequence-privilege",
              privilegeViolation(
                  "ALTER DEFAULT PRIVILEGES IN SCHEMA item GRANT USAGE ON SEQUENCES TO item_module")),
          lintCase(
              "g3-unnumbered-file",
              "M16 grant-m-item.yaml",
              "G3 grant-m-item: GRANT SELECT ON TABLE item.m_item TO \"${appDatabaseUsername}\""),
          lintCase(
              "m12-enum-without-comment",
              sqlAllowlist(
                  "20261208000200-create-item-status: CREATE TYPE item.item_status AS ENUM ('active');",
                  "20261208000200-create-item-status: DROP TYPE item.item_status;"),
              "M12 20261208000200-create-item-status"),
          lintCase(
              "m12-materialized-view-without-comment",
              sqlAllowlist(
                  "20261208000200-create-mv-m-item: CREATE MATERIALIZED VIEW item.mv_m_item AS SELECT item_id"
                      + " FROM item.m_item;",
                  "20261208000200-create-mv-m-item: DROP MATERIALIZED VIEW item.mv_m_item;"),
              "M12 20261208000200-create-mv-m-item"),
          lintCase(
              "m17-create-procedure-text",
              sqlAllowlist(DROP_FUNCTION),
              "M17 20261208000200-create-fn-one: createProcedure CREATE FUNCTION item.fn_one()"
                  + " RETURNS integer LANGUAGE sql AS 'SELECT 1';"),
          lintCase(
              "m17-create-procedure-path",
              sqlAllowlist(DROP_FUNCTION),
              "M17 20261208000200-create-fn-one: createProcedure sql/fn-one.sql"),
          lintCase(
              "unused-allowlist-entry",
              sqlAllowlist("20261208163900-unused: SELECT 1;"),
              "ALLOWLIST M17 20261208163900-unused: SELECT 1;"),
          lintCase(
              "s1-policy-missing-ok",
              ROW_SECURITY + MISSING_OK_POLICY,
              ARBITRARY_SQL + MISSING_OK_POLICY + ";",
              INCOMPLETE_ROW_SECURITY),
          lintCase(
              "s1-policy-to-role",
              ROW_SECURITY + ROLE_POLICY,
              ARBITRARY_SQL + ROLE_POLICY + ";",
              INCOMPLETE_ROW_SECURITY),
          lintCase(
              "s1-exempt-schema",
              ROW_SECURITY + EXEMPT_ENABLE,
              ROW_SECURITY + EXEMPT_FORCE,
              ROW_SECURITY + EXEMPT_POLICY,
              ARBITRARY_SQL + String.join(";\n", EXEMPT_ENABLE, EXEMPT_FORCE, EXEMPT_POLICY) + ";"),
          lintCase("s2-without-force", INCOMPLETE_ROW_SECURITY),
          lintCase("k4-single-column-in-tenant-schema", ITEM_LINE_FOREIGN_KEY),
          lintCase("k4-column-constraint", "K4 item.t_item_line.item_id"),
          lintCase("k4-on-delete-cascade", ITEM_LINE_FOREIGN_KEY),
          lintCase("k4-cross-schema-and-name", "K4 item.t_item_line_item_id_fkey"),
          lintCase("m7-create-index-on-existing-table", "M7 item.idx_1_m_item"),
          lintCase(
              "m7-sql-index-without-concurrently",
              sqlAllowlist(
                  "20261208000200-create-idx-1-m-item: CREATE INDEX idx_1_m_item ON item.m_item (item_code);",
                  "20261208000200-create-idx-1-m-item: DROP INDEX item.idx_1_m_item;"),
              "M7 item.idx_1_m_item"),
          lintCase("m8-add-not-null-on-existing-table", "M8 item.m_item.item_name"),
          lintCase("k3-add-unique-constraint", "K3 item.m_item.item_code"),
          lintCase("k3-column-unique", "K3 item.m_item.item_name"),
          lintCase("c1-missing-common-column", "C1 item.m_item.patched_id"),
          lintCase("c1-wrong-type", "C1 item.m_item.created_by"),
          lintCase(
              "c1-not-null-violated", "C1 item.m_item.created_at", "C1 item.m_item.patched_at"),
          lintCase("c1-dropped-by-later-changeset", "C1 item.m_item.lock_no"),
          lintCase("c2-work-table-omits-without-comment", "C2 item.w_item"),
          lintCase("c3-default-on-common-column", "C3 item.m_item.created_at"),
          lintCase("n1-keyword-column", "N1 item.m_item.order"),
          lintCase("n1-keyword-table", "N1 item.order", "N5 item.order"),
          lintCase("n2-uppercase-identifier", "N2 item.m_item.itemName"),
          lintCase("n3-column-same-as-table", "N3 item.m_item.m_item"),
          lintCase(
              "n4-identifier-too-long",
              "N4 item.m_item.item_description_for_the_identifier_length_limit_check_xxxxxxxxx"),
          lintCase("n5-table-without-prefix", "N5 item.goods_item"),
          lintCase("n5-view-without-prefix", "N5 item.m_item_summary"),
          lintCase("n6-at-not-timestamptz", "N6 item.m_item.ordered_at"),
          lintCase("n6-date-not-date", "N6 item.m_item.sale_date"),
          lintCase("n6-is-not-boolean", "N6 item.m_item.is_active"),
          lintCase("n6-has-not-boolean", "N6 item.m_item.has_stock"),
          lintCase("n7-primary-key-name", "N7 item.m_item_pkey"),
          lintCase("n7-primary-key-name-missing", "N7 " + M_ITEM),
          lintCase("n7-add-primary-key-name", "N7 item.m_item_pkey"),
          lintCase("n7-index-name", "N7 item.m_item_idx"),
          lintCase("n7-unique-index-name", "N7 item.idx_1_m_item"),
          lintCase("n8-sequence-name", "N8 item.m_item_seq"),
          lintCase("n11-logical-delete-column", "N11 item.m_item.is_deleted"),
          lintCase(
              "t1-banned-types",
              "T1 item.m_item.code_char",
              "T1 item.m_item.memo_text",
              "T1 item.m_item.memo_varchar",
              "T1 item.m_item.row_serial",
              "T1 item.m_item.row_bigserial",
              "T1 item.m_item.small_count",
              "T1 item.m_item.ratio_real",
              "T1 item.m_item.price_money"));

  @Test
  @DisplayName("本番のchangesetは規約を満たす")
  void productionChangesetsConform() {
    final List<ConventionViolation> violations =
        ChangesetLint.lint(
            ChangesetLint.PRODUCTION_CHANGESETS, ChangesetLint.ALLOWLIST, Clock.systemUTC());

    assertThat(violations)
        .as("%s の違反: %s", ChangesetLint.PRODUCTION_CHANGESETS, violations)
        .isEmpty();
  }

  @Test
  @DisplayName("テスト専用の harness のchangesetは、本番のchangesetと同じ規約を満たす")
  void harnessChangesetsConform() {
    final List<ConventionViolation> violations =
        ChangesetLint.lint(
            ChangesetLint.HARNESS_CHANGESETS, ChangesetLint.HARNESS_ALLOWLIST, Clock.systemUTC());

    assertThat(violations).as("%s の違反: %s", ChangesetLint.HARNESS_CHANGESETS, violations).isEmpty();
  }

  @Test
  @DisplayName("本番の許可リストの各項目に理由がある")
  void productionAllowlistEntriesHaveReasons() {
    assertThat(ChangesetLint.ALLOWLIST)
        .as("ChangesetLint.ALLOWLIST")
        .allSatisfy(entry -> assertThat(entry.reason()).as("%s の理由", entry.key()).isNotBlank());
  }

  @Test
  @DisplayName("フィクスチャのディレクトリとケースの一覧が一致する")
  void everyFixtureDirectoryHasACase() {
    assertThat(directories("valid"))
        .as("%s/valid", FIXTURES)
        .isEqualTo(VALID_CASES.stream().map(LintCase::dir).collect(Collectors.toSet()));
    assertThat(directories("invalid"))
        .as("%s/invalid", FIXTURES)
        .isEqualTo(INVALID_CASES.stream().map(LintCase::dir).collect(Collectors.toSet()));
  }

  @ParameterizedTest(name = "{0}")
  @FieldSource("VALID_CASES")
  @DisplayName("規約を満たすchangesetには違反がない")
  void validFixturesHaveNoViolations(final LintCase lintCase) {
    final Path dir = FIXTURES.resolve("valid").resolve(lintCase.dir());

    final List<ConventionViolation> violations =
        ChangesetLint.lint(dir, lintCase.allowlist(), FIXTURE_CLOCK);

    assertThat(violations).as("%s の違反: %s", dir, violations).isEmpty();
  }

  @ParameterizedTest(name = "{0}")
  @FieldSource("INVALID_CASES")
  @DisplayName("規約に反するchangesetは期待した違反だけを報告する")
  void invalidFixturesReportExactlyTheExpectedViolations(final LintCase lintCase) {
    final Path dir = FIXTURES.resolve("invalid").resolve(lintCase.dir());

    final List<ConventionViolation> violations =
        ChangesetLint.lint(dir, lintCase.allowlist(), FIXTURE_CLOCK);

    assertThat(violations.stream().map(ConventionViolation::key).collect(Collectors.toSet()))
        .as("%s の違反: %s", dir, violations)
        .isEqualTo(lintCase.expected());
  }

  private static Set<String> directories(final String kind) {
    try (Stream<Path> entries = Files.list(FIXTURES.resolve(kind))) {
      return entries.map(path -> path.getFileName().toString()).collect(Collectors.toSet());
    } catch (final IOException e) {
      throw new AssertionError("フィクスチャのディレクトリを読めない: " + FIXTURES.resolve(kind), e);
    }
  }

  /** 権限のSQLの違反のキー。 */
  private static String privilegeViolation(final String statement) {
    return "G3 " + GRANT_CHANGESET + ": " + statement;
  }

  private static LintCase lintCase(final String dir, final String... expected) {
    return new LintCase(dir, List.of(), Set.of(expected));
  }

  private static LintCase lintCase(
      final String dir, final List<AllowlistEntry> allowlist, final String... expected) {
    return new LintCase(dir, allowlist, Set.of(expected));
  }

  private static List<AllowlistEntry> sqlAllowlist(final String... targets) {
    return Stream.of(targets)
        .map(target -> new AllowlistEntry("M17", target, "フィクスチャで他の規則を検証するため"))
        .toList();
  }

  /**
   * フィクスチャの1ケース。
   *
   * @param dir {@code valid}または{@code invalid}の下のディレクトリ名
   * @param allowlist ケースに渡す許可リスト
   * @param expected 期待する違反のキー（{@code 規則 対象}）
   */
  /* package */ record LintCase(String dir, List<AllowlistEntry> allowlist, Set<String> expected) {

    @Override
    public String toString() {
      return dir;
    }
  }
}

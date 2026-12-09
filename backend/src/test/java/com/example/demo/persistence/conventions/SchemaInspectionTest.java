package com.example.demo.persistence.conventions;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.DemoApplication;
import com.example.demo.harness.HarnessModule;
import com.example.demo.jooq.harness.Harness;
import com.example.demo.shared.persistence.ModuleRoles;
import com.example.demo.testkit.DatabaseTest;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.jooq.DSLContext;
import org.jooq.DataType;
import org.jooq.SQLDialect;
import org.jooq.impl.DSL;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.modulith.core.ApplicationModules;

/**
 * マイグレーション済みのテストDBを、アプリロールで{@code pg_catalog}から読んで検査する。
 *
 * <p>業務の表がテーブル、テナント、外部キーの規約を満たすことと、アプリロールが業務のスキーマに権限を持たないこと、モジュールのロールが依存の方向の権限だけを持つこと、マイグレーションロールがsuperuserでもBYPASSRLSでもないことを確かめる。DBのテーブルが保持期限と個人データの一覧に載っていることも確かめる。判定の拒否経路は{@link
 * SchemaConventionsTest}が違反を含む行で検証する。
 */
@DatabaseTest
class SchemaInspectionTest {

  /** テーブルごとの保持期限と個人データの有無の一覧。{@code backend}をカレントにして実行する。 */
  private static final Path RETENTION_DOCUMENT =
      Path.of("../docs/database/table-retention-and-personal-data.md");

  /** 一覧の表がある節の見出し。 */
  private static final String RETENTION_HEADING = "## 保持期限と個人データ";

  /** 一覧の表の行から、{@code スキーマ.テーブル}を取り出す。 */
  private static final Pattern TABLE_ROW =
      Pattern.compile("^\\| `([a-z0-9_]+\\.[a-z0-9_]+)`\\s*\\|", Pattern.MULTILINE);

  /** Liquibaseの管理テーブルのスキーマ。一覧に載せない。テスト専用のharnessのスキーマも、本番にないため載せない。 */
  private static final String LIQUIBASE_SCHEMA = "liquibase";

  /**
   * Spring Modulith のモジュール。テストのトランザクションの外のクラスの初期化で読む。クラスを読む間に DB の接続が {@code
   * idle_in_transaction_session_timeout} を超えて切られないためである。
   */
  private static final ApplicationModules APPLICATION_MODULES =
      ApplicationModules.of(DemoApplication.class);

  /** harness の jOOQ の型を PostgreSQL の型の名前にする設定。 */
  private static final org.jooq.Configuration POSTGRES =
      DSL.using(SQLDialect.POSTGRES).configuration();

  /** アプリロールで接続したjOOQのコンテキスト。 */
  @Autowired private DSLContext dsl;

  /** changesetを適用したマイグレーションロールの名前。 */
  @Value("${MIGRATION_DB_USERNAME}")
  private String migrationRole;

  @Test
  @DisplayName("マイグレーション後のスキーマは規約を満たす")
  void migratedSchemaConforms() {
    final List<ConventionViolation> violations =
        SchemaConventions.check(
            SchemaCatalog.read(dsl, migrationRole), SchemaConventions.ALLOWLIST);

    assertThat(violations).as("スキーマ検査の違反: %s", violations).isEmpty();
  }

  @Test
  @DisplayName("モジュールのロールは、ログインできず、依存の方向の権限だけを持つ")
  void moduleRolesMatchModuleDependencies() {
    final CatalogSnapshot snapshot = SchemaCatalog.read(dsl, migrationRole);

    final List<ConventionViolation> violations = new ArrayList<>();
    violations.addAll(
        ModulePrivilegeConventions.roles(
            snapshot.moduleRoles(), HarnessModule.MODULE_ROLES.modules()));
    violations.addAll(
        ModulePrivilegeConventions.privileges(
            snapshot.moduleRoles(), moduleDependencies(), snapshot.relations()));

    assertThat(violations).as("モジュールのロールの違反: %s", violations).isEmpty();
  }

  /**
   * Spring Modulith が見つけた、機能モジュールの直接の依存先（機能モジュールだけ）。
   *
   * <p>テスト専用の harness は Spring Modulith のモジュールでない（テストのコードを読まない）。harness の changeset が tenancy の表の
   * SELECT を与えるので、tenancy に依存するとみなす（ADR-151）。
   */
  private static Map<String, Set<String>> moduleDependencies() {
    final ApplicationModules modules = APPLICATION_MODULES;
    final Map<String, Set<String>> dependencies =
        new HashMap<>(
            ModuleRoles.MODULES.stream()
                .collect(
                    Collectors.toMap(
                        Function.identity(),
                        name ->
                            modules
                                .getModuleByName(name)
                                .orElseThrow(() -> new AssertionError("モジュールがない: " + name))
                                .getDirectDependencies(modules)
                                .uniqueModules()
                                .map(module -> module.getIdentifier().toString())
                                .filter(ModuleRoles.MODULES::contains)
                                .collect(Collectors.toSet()))));
    // harness の changeset（db/harness/changesets/20261208000100-create-harness-tables.yaml）の tenancy
    // への GRANT
    // を写す。GRANT を変えたら、この辺も同じ変更で変える。
    dependencies.put(HarnessModule.MODULE, Set.of("tenancy"));
    return dependencies;
  }

  @Test
  @DisplayName("手で書いた harness の jOOQ の表は、テストの DB の harness のスキーマと、表、カラム、型、NULL の可否が一致する")
  void harnessJooqTablesMatchSchema() {
    final Set<String> declared =
        Harness.HARNESS.getTables().stream()
            .flatMap(table ->
                Arrays.stream(table.fields())
                    .map(field ->
                        column(
                            table.getName(),
                            field.getName(),
                            typeName(field.getDataType()),
                            !field.getDataType().nullable())))
            .collect(Collectors.toCollection(TreeSet::new));
    final Set<String> migrated =
        SchemaCatalog.read(dsl, migrationRole).columns().stream()
            .filter(row -> HarnessModule.MODULE.equals(row.schema()))
            .map(row -> column(row.table(), row.column(), row.typeName(), row.notNull()))
            .collect(Collectors.toCollection(TreeSet::new));

    assertThat(declared)
        .as(
            "jooq/harness/Harness.java の表のカラム。直し方：harness の changeset を変えたら、同じ変更で Harness.java の表を合わせる")
        .isEqualTo(migrated);
  }

  private static String column(
      final String table, final String column, final String type, final boolean notNull) {
    return table + "." + column + " " + type + (notNull ? " not null" : "");
  }

  /**
   * jOOQ の型を、{@code format_type} が返す PostgreSQL の型の名前にする。jOOQ は integer と character varying を別名で書く。
   */
  private static String typeName(final DataType<?> type) {
    final String name = type.getCastTypeName(POSTGRES);
    return "int".equals(name) ? "integer" : name.replaceFirst("^varchar\\(", "character varying(");
  }

  @Test
  @DisplayName("テーブルは保持期限と個人データの一覧に載っている")
  void everyTableIsListedInRetentionDocument() throws IOException {
    final Set<String> actual =
        SchemaCatalog.read(dsl, migrationRole).relations().stream()
            .filter(CatalogSnapshot.RelationRow::isTable)
            .filter(row -> !LIQUIBASE_SCHEMA.equals(row.schema()))
            .filter(row -> !HarnessModule.MODULE.equals(row.schema()))
            .map(row -> row.schema() + "." + row.name())
            .collect(Collectors.toCollection(TreeSet::new));

    assertThat(documentedTables(Files.readString(RETENTION_DOCUMENT)))
        .as("%sの「保持期限と個人データ」の表の行。直し方：テーブルを足す、消すchangesetと同じ変更で行を足す、消す", RETENTION_DOCUMENT)
        .isEqualTo(actual);
  }

  /** 一覧の「保持期限と個人データ」の節にある表の、先頭の列のテーブル名。次の節の表は読まない。 */
  private static Set<String> documentedTables(final String markdown) {
    final int start = markdown.indexOf(RETENTION_HEADING);
    final int end = markdown.indexOf("\n## ", start + RETENTION_HEADING.length());
    final Matcher row =
        TABLE_ROW.matcher(markdown.substring(start, end < 0 ? markdown.length() : end));
    final Set<String> tables = new TreeSet<>();
    while (row.find()) {
      tables.add(row.group(1));
    }
    return tables;
  }

  @Test
  @DisplayName("キーワード一覧はpg_get_keywords()と一致する")
  void keywordFileMatchesServerKeywords() {
    final Set<String> serverKeywords =
        dsl
            .resultQuery("SELECT word FROM pg_get_keywords()")
            .fetch(r -> r.get("word", String.class))
            .stream()
            .collect(Collectors.toSet());

    assertThat(ChangesetTableRules.postgresqlKeywords())
        .as("%s と pg_get_keywords()", ChangesetTableRules.KEYWORDS_FILE)
        .isEqualTo(serverKeywords);
  }
}

package com.example.demo.persistence.conventions;

import static com.example.demo.persistence.conventions.CatalogRows.BTREE;
import static com.example.demo.persistence.conventions.CatalogRows.ITEM;
import static com.example.demo.persistence.conventions.CatalogRows.ITEM_ID;
import static com.example.demo.persistence.conventions.CatalogRows.MODULITH;
import static com.example.demo.persistence.conventions.CatalogRows.TABLE;
import static com.example.demo.persistence.conventions.CatalogRows.columnRow;
import static com.example.demo.persistence.conventions.CatalogRows.index;
import static com.example.demo.persistence.conventions.CatalogRows.keys;
import static com.example.demo.persistence.conventions.CatalogRows.tenantColumn;
import static com.example.demo.persistence.conventions.CatalogRows.tenantPolicy;
import static com.example.demo.persistence.conventions.CatalogRows.tenantTable;
import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.persistence.conventions.CatalogSnapshot.ColumnRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.ConstraintRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.FunctionRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.LogicalName;
import com.example.demo.persistence.conventions.CatalogSnapshot.ModuleRoleRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.Origin;
import com.example.demo.persistence.conventions.CatalogSnapshot.RelationPrivilegeRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.RelationRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.RoleRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.SchemaPrivilegeRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.TriggerRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.TypeRow;
import com.example.demo.persistence.conventions.CatalogSnapshot.ViewDependencyRow;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

/**
 * スキーマ検査の純粋な判定（{@link SchemaConventions}、{@link SchemaTableConventions}、{@link
 * SchemaPrivilegeConventions}）を、違反を含む行のデータで検証する。
 *
 * <p>DBに接続しない。各テストは違反の規則の記号と対象を、{@code 規則 対象}のキーの集合で確かめる。
 */
// 共有の行と定数（CatalogRows）を static import で読む。
@SuppressWarnings("PMD.TooManyStaticImports")
class SchemaConventionsTest {

  /** Liquibaseの管理テーブルのスキーマ。 */
  private static final String LIQUIBASE = "liquibase";

  /** integerの型名。 */
  private static final String INTEGER = "integer";

  /** 商品のモジュールとスキーマの名前。 */
  private static final String PRODUCT = "product";

  /** 商品のモジュールのロール。 */
  private static final String PRODUCT_ROLE = "product_module";

  /** トリガー名。 */
  private static final String TRIGGER = "trg";

  /** アプリロール。 */
  private static final String ROLE = "demo";

  /** マイグレーションロール。 */
  private static final String MIGRATION_ROLE = "demo_migration";

  @Test
  @DisplayName("規約を満たす行だけなら違反がない")
  void conformingSnapshotHasNoViolations() {
    final CatalogSnapshot snapshot =
        new CatalogSnapshot(
            List.of(tenantTable(ITEM, TABLE, ITEM_ID), relation(MODULITH, "r", false, null)),
            List.of(
                columnRow(ITEM, TABLE, ITEM_ID, new LogicalName("品目ID", Origin.PLAIN)),
                tenantColumn(ITEM, TABLE),
                column(MODULITH, INTEGER, "b", "", "", "nextval('x'::regclass)")),
            List.of(
                new ConstraintRow(ITEM, TABLE, "pk_m_item", "p", null),
                new ConstraintRow(ITEM, TABLE, "m_item_item_code_not_null", "n", null)),
            List.of(
                index(ITEM, BTREE, true, 1, 1),
                index(MODULITH, "hash", false, 1, 1),
                index(LIQUIBASE, BTREE, false, 2, 3)),
            List.of(new TriggerRow(MODULITH, TABLE, TRIGGER)),
            List.of(new TypeRow(LIQUIBASE, "status", "e")),
            List.of(new FunctionRow(MODULITH, "modulith.fn()")),
            List.of(),
            List.of("plpgsql", "btree_gist"),
            0,
            cleanRole(),
            new RoleRow(MIGRATION_ROLE, false, false, false, false, false, true),
            List.of(
                new SchemaPrivilegeRow(ITEM, false, false, false),
                new SchemaPrivilegeRow(MODULITH, true, false, false),
                new SchemaPrivilegeRow(LIQUIBASE, false, false, false)),
            List.of(
                relationPrivilege(MODULITH, true, false, false),
                relationPrivilege(ITEM, false, false, false),
                relationPrivilege(LIQUIBASE, false, false, false)),
            List.of(),
            List.of(tenantPolicy(ITEM, TABLE)));

    assertThat(SchemaConventions.check(snapshot, List.of())).as("違反").isEmpty();
  }

  @Test
  @DisplayName("許可リストに載せた違反を抑止し、使われない項目を報告する")
  void allowlistSuppressesMatchesAndReportsUnusedEntries() {
    final List<ConventionViolation> found =
        List.of(new ConventionViolation("K7", "item.idx_1_m_item", "gin"));
    final List<AllowlistEntry> allowlist =
        List.of(
            new AllowlistEntry("K7", "item.idx_1_m_item", "全文検索"),
            new AllowlistEntry("K7", "item.idx_2_m_item", "使われない"));

    assertThat(keys(AllowlistEntry.apply(found, allowlist)))
        .as("許可リスト: %s", allowlist)
        .containsExactly("ALLOWLIST K7 item.idx_2_m_item");
  }

  @Test
  @DisplayName("スキーマ検査の許可リストの各項目に理由がある")
  void allowlistEntriesHaveReasons() {
    assertThat(SchemaConventions.ALLOWLIST)
        .as("SchemaConventions.ALLOWLIST")
        .allSatisfy(entry -> assertThat(entry.reason()).as("%s の理由", entry.key()).isNotBlank());
  }

  /** 関数、ビュー、継承、拡張機能。 */
  /* package */ @Nested
  class ObjectRulesTest {

    @Test
    @DisplayName("O1：業務スキーマの関数を拒否する")
    void rejectsFunctions() {
      assertThat(
              keys(SchemaConventions.functions(List.of(new FunctionRow(ITEM, "item.fn(bigint)")))))
          .containsExactly("O1 item.item.fn(bigint)");
    }

    @Test
    @DisplayName("O3：入れ子のビューを拒否する")
    void rejectsNestedViews() {
      final List<ViewDependencyRow> rows =
          List.of(new ViewDependencyRow(ITEM, "v_m_item_2", ITEM, "v_m_item"));

      assertThat(keys(SchemaConventions.viewDependencies(rows)))
          .containsExactly("O3 item.v_m_item_2");
    }

    @Test
    @DisplayName("O4：パーティションでないテーブル継承を拒否する")
    void rejectsInheritance() {
      assertThat(
              keys(SchemaConventions.inheritance(List.of(relation(ITEM, "r", true, "m_parent")))))
          .containsExactly("O4 item.m_item");
    }

    @Test
    @DisplayName("O7：許可していない拡張機能を拒否し、plpgsqlを受け入れる")
    void rejectsUnpermittedExtensions() {
      assertThat(keys(SchemaConventions.extensions(List.of("plpgsql", "dblink", "postgres_fdw"))))
          .containsExactlyInAnyOrder("O7 dblink", "O7 postgres_fdw");
    }

    @Test
    @DisplayName("modulithとliquibaseの関数、ビュー、継承を判定しない")
    void ignoresFrameworkSchemas() {
      assertThat(
              SchemaConventions.functions(
                  List.of(new FunctionRow(MODULITH, "f()"), new FunctionRow(LIQUIBASE, "g()"))))
          .as("関数")
          .isEmpty();
      assertThat(
              SchemaConventions.viewDependencies(
                  List.of(new ViewDependencyRow(MODULITH, "v_a", MODULITH, "v_b"))))
          .as("ビュー")
          .isEmpty();
      assertThat(SchemaConventions.inheritance(List.of(relation(LIQUIBASE, "r", true, "p"))))
          .as("継承")
          .isEmpty();
    }
  }

  /** ロールの権限。 */
  /* package */ @Nested
  class PrivilegeRulesTest {

    @Test
    @DisplayName("G1：ロールのDDLにつながる属性を拒否する")
    void rejectsPowerfulRoleAttributes() {
      final RoleRow role = new RoleRow(ROLE, true, true, true, true, true, true);

      assertThat(keys(SchemaPrivilegeConventions.appRole(role, List.of(), List.of())))
          .containsExactlyInAnyOrder(
              "G1 demo:SUPERUSER",
              "G1 demo:CREATEDB",
              "G1 demo:CREATEROLE",
              "G1 demo:REPLICATION",
              "G1 demo:BYPASSRLS",
              "G1 demo:CREATE:DATABASE");
    }

    @Test
    @DisplayName("G1：スキーマのCREATEと所有を拒否する")
    void rejectsSchemaCreateAndOwnership() {
      final List<SchemaPrivilegeRow> schemas =
          List.of(new SchemaPrivilegeRow(ITEM, true, true, true));

      assertThat(keys(SchemaPrivilegeConventions.appRole(cleanRole(), schemas, List.of())))
          .containsExactlyInAnyOrder(
              "G1 demo:CREATE:item", "G1 demo:OWNER:item", "G1 demo:USAGE:item");
    }

    @Test
    @DisplayName("G1：modulith以外のスキーマのUSAGEを拒否し、modulithとPostgreSQLの既定のpublicのUSAGEを受け入れる")
    void rejectsUsageOnSchemasOtherThanModulith() {
      final List<SchemaPrivilegeRow> schemas =
          List.of(
              new SchemaPrivilegeRow(MODULITH, true, false, false),
              new SchemaPrivilegeRow("public", true, false, false),
              new SchemaPrivilegeRow(ITEM, true, false, false),
              new SchemaPrivilegeRow(LIQUIBASE, true, false, false));

      assertThat(keys(SchemaPrivilegeConventions.appRole(cleanRole(), schemas, List.of())))
          .containsExactlyInAnyOrder("G1 demo:USAGE:item", "G1 demo:USAGE:liquibase");
    }

    @Test
    @DisplayName("G1：modulith以外のテーブルへの権限とDML以外のテーブルの権限を拒否する")
    void rejectsBusinessRelationsAndNonDmlPrivileges() {
      final List<RelationPrivilegeRow> relations =
          List.of(
              relationPrivilege(LIQUIBASE, true, false, false),
              relationPrivilege(ITEM, true, true, true),
              new RelationPrivilegeRow(ITEM, "m_other", true, false, true, true, true, false));

      assertThat(keys(SchemaPrivilegeConventions.appRole(cleanRole(), List.of(), relations)))
          .containsExactlyInAnyOrder(
              "G1 demo:ANY:liquibase.m_item",
              "G1 demo:ANY:item.m_item",
              "G1 demo:ANY:item.m_other",
              "G1 demo:TRUNCATE:item.m_item",
              "G1 demo:OWNER:item.m_item",
              "G1 demo:REFERENCES:item.m_other",
              "G1 demo:TRIGGER:item.m_other",
              "G1 demo:MAINTAIN:item.m_other");
    }

    @Test
    @DisplayName("G2：マイグレーションロールのsuperuserとBYPASSRLSを拒否する")
    void rejectsSuperuserAndBypassRlsOnMigrationRole() {
      final RoleRow role = new RoleRow(MIGRATION_ROLE, true, false, false, false, true, true);

      assertThat(keys(SchemaPrivilegeConventions.migrationRole(role)))
          .containsExactlyInAnyOrder("G2 demo_migration:SUPERUSER", "G2 demo_migration:BYPASSRLS");
    }

    @Test
    @DisplayName("G2：表を作れるマイグレーションロールを受け入れる")
    void acceptsMigrationRoleThatCanCreate() {
      final RoleRow role = new RoleRow(MIGRATION_ROLE, false, false, false, false, false, true);

      assertThat(SchemaPrivilegeConventions.migrationRole(role)).isEmpty();
    }
  }

  /** モジュールのロールの形と権限。 */
  /* package */ @Nested
  class ModuleRoleRulesTest {

    /** 機能モジュールの直接の依存先。ordering は product を読む。 */
    private final Map<String, Set<String>> dependencies =
        Map.of(PRODUCT, Set.of(), "ordering", Set.of(PRODUCT));

    /** 業務のテーブルとイベントの出版の表。 */
    private final List<RelationRow> relations =
        List.of(
            new RelationRow(PRODUCT, "m_product", "r", null, null),
            new RelationRow("ordering", "t_order", "r", null, null),
            new RelationRow("modulith", "event_publication", "r", null, null));

    @Test
    @DisplayName("G4：ログインできる、DDLの属性を持つ、アプリロールが継承するモジュールのロールを拒否する")
    void rejectsPowerfulModuleRoles() {
      final ModuleRoleRow bad =
          new ModuleRoleRow(
              new RoleRow(PRODUCT_ROLE, true, true, true, true, true, true),
              true,
              false,
              true,
              Set.of());

      assertThat(keys(ModulePrivilegeConventions.roles(List.of(bad), Set.of(PRODUCT))))
          .containsExactlyInAnyOrder(
              "G4 product_module:SUPERUSER",
              "G4 product_module:CREATEDB",
              "G4 product_module:CREATEROLE",
              "G4 product_module:REPLICATION",
              "G4 product_module:BYPASSRLS",
              "G4 product_module:CREATE:DATABASE",
              "G4 product_module:LOGIN",
              "G4 product_module:APP_ROLE_CANNOT_SET",
              "G4 product_module:APP_ROLE_INHERITS");
    }

    @Test
    @DisplayName("G4：モジュールに対応するロールがない、ロールに対応するモジュールがないことを拒否する")
    void rejectsMissingAndUnexpectedModuleRoles() {
      final ModuleRoleRow stray = moduleRole("stray_module", Set.of());

      assertThat(keys(ModulePrivilegeConventions.roles(List.of(stray), Set.of(PRODUCT))))
          .containsExactlyInAnyOrder("G4 product_module:MISSING", "G4 stray_module:UNEXPECTED");
    }

    @Test
    @DisplayName("G4：切り替えだけができるログインできないロールを受け入れる")
    void acceptsSwitchOnlyRole() {
      assertThat(
              ModulePrivilegeConventions.roles(
                  List.of(moduleRole(PRODUCT_ROLE, Set.of())), Set.of(PRODUCT)))
          .isEmpty();
    }

    @Test
    @DisplayName("G5：自分のスキーマのDML、依存先のSELECT、出版へのINSERTだけを受け入れる")
    void acceptsExpectedPrivileges() {
      final ModuleRoleRow product =
          moduleRole(
              PRODUCT_ROLE,
              Set.of(
                  "USAGE:product",
                  "SELECT:product.m_product",
                  "INSERT:product.m_product",
                  "UPDATE:product.m_product",
                  "DELETE:product.m_product",
                  "USAGE:modulith",
                  "INSERT:modulith.event_publication"));

      assertThat(ModulePrivilegeConventions.privileges(List.of(product), dependencies, relations))
          .isEmpty();
    }

    @Test
    @DisplayName("G5：依存の方向に逆らう読み取りと、余計な権限と、足りない権限を拒否する")
    void rejectsUnexpectedAndMissingPrivileges() {
      final ModuleRoleRow product =
          moduleRole(
              PRODUCT_ROLE,
              Set.of(
                  "USAGE:product",
                  "SELECT:product.m_product",
                  "INSERT:product.m_product",
                  "UPDATE:product.m_product",
                  "USAGE:ordering",
                  "SELECT:ordering.t_order",
                  "TRUNCATE:product.m_product",
                  "USAGE:modulith",
                  "INSERT:modulith.event_publication"));

      assertThat(
              keys(
                  ModulePrivilegeConventions.privileges(List.of(product), dependencies, relations)))
          .containsExactlyInAnyOrder(
              "G5 product_module:unexpected:USAGE:ordering",
              "G5 product_module:unexpected:SELECT:ordering.t_order",
              "G5 product_module:unexpected:TRUNCATE:product.m_product",
              "G5 product_module:missing:DELETE:product.m_product");
    }

    @Test
    @DisplayName("G5：依存先のスキーマのSELECTが足りないことを拒否する")
    void rejectsMissingDependencyPrivileges() {
      final ModuleRoleRow ordering =
          moduleRole(
              "ordering_module",
              Set.of(
                  "USAGE:ordering",
                  "SELECT:ordering.t_order",
                  "INSERT:ordering.t_order",
                  "UPDATE:ordering.t_order",
                  "DELETE:ordering.t_order",
                  "USAGE:modulith",
                  "INSERT:modulith.event_publication"));

      assertThat(
              keys(
                  ModulePrivilegeConventions.privileges(
                      List.of(ordering), dependencies, relations)))
          .containsExactlyInAnyOrder(
              "G5 ordering_module:missing:USAGE:product",
              "G5 ordering_module:missing:SELECT:product.m_product");
    }

    private ModuleRoleRow moduleRole(final String name, final Set<String> privileges) {
      return new ModuleRoleRow(
          new RoleRow(name, false, false, false, false, false, false),
          false,
          true,
          false,
          privileges);
    }
  }

  private static RelationRow relation(
      final String schema, final String relkind, final boolean hasPrimaryKey, final String parent) {
    return new RelationRow(schema, TABLE, relkind, hasPrimaryKey ? ITEM_ID : null, parent);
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

  private static RoleRow cleanRole() {
    return new RoleRow(ROLE, false, false, false, false, false, false);
  }

  private static RelationPrivilegeRow relationPrivilege(
      final String schema,
      final boolean anyPrivilege,
      final boolean truncate,
      final boolean owned) {
    return new RelationPrivilegeRow(
        schema, TABLE, anyPrivilege, truncate, false, false, false, owned);
  }
}

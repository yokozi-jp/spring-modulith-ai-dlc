package com.example.demo.shared.persistence;

import com.example.demo.jooq.DefaultCatalog;
import java.util.Collection;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.jooq.Schema;
import org.jspecify.annotations.Nullable;

/**
 * DB のロールに切り替える機能モジュールとそのスキーマ、トランザクションの名前からモジュールのロールを引く規則（ADR-094）。
 *
 * <p>ロールは {@code <module>_module}、スキーマは {@code <module>} である。ロールは環境を作る手順（{@code
 * docker/initdb/03-create-module-roles.sh}、本番は {@code
 * docs/database/connections.md}）で先に作る。モジュールを足したら、{@link #MODULES} とその手順に同じ名前を足す。{@link #MODULES}
 * の足し忘れは、jOOQ のスキーマとの不一致として {@code ModuleRolesTest} が止める。手順の足し忘れは、{@code ModuleRolesTest}
 * とカタログのテストが止める。
 *
 * <p>本番は {@link #PRODUCTION} を Bean にする。テストは、テストの専用のモジュールを {@link #with} で足した値を Bean
 * にし、本番と同じ規則で動かす。
 */
public final class ModuleRoles {

  /**
   * ロールとスキーマを持つ本番の機能モジュール。テストだけのモジュールを含まない。
   *
   * <p>本番の一覧と突き合わせる検査が読む。jOOQ の生成したスキーマと initdb のロールの一覧との一致（{@code
   * ModuleRolesTest}）、モジュールのコードの規則（{@code DatabaseConventionsArchTest}）、Spring Modulith
   * のモジュールの依存（{@code SchemaInspectionTest}）である。値が持つモジュールは {@link #modules()} で読む。
   */
  public static final Set<String> MODULES = Set.of("tenancy");

  /** テナントの RLS の外に表を置くモジュール。{@code tenancy} は、テナントを選ぶ前に引く表を持つ（ADR-107）。 */
  public static final Set<String> RLS_EXEMPT_MODULES = Set.of("tenancy");

  /** 本番のモジュール。スキーマは jOOQ の生成したカタログから引く。 */
  public static final ModuleRoles PRODUCTION =
      new ModuleRoles(
          MODULES.stream()
              .map(module ->
                  Objects.requireNonNull(
                      DefaultCatalog.DEFAULT_CATALOG.getSchema(module), "schema: " + module))
              .toList());

  /** ロール名の接尾辞。 */
  private static final String ROLE_SUFFIX = "_module";

  /** モジュール名を切り出す基準のベースパッケージ（末尾に {@code .} を含む）。 */
  private static final String BASE_PACKAGE =
      PgmCdAspect.basePackageOf(ModuleRoles.class.getPackageName());

  /** モジュールの名前から、そのスキーマへの対応。 */
  private final Map<String, Schema> schemas;

  /** {@link #schemas} のうち、{@link #RLS_EXEMPT_MODULES} にないモジュール。 */
  private final Set<String> tenantScoped;

  private ModuleRoles(final Collection<Schema> schemas) {
    this.schemas =
        schemas.stream()
            .collect(Collectors.toUnmodifiableMap(Schema::getName, Function.identity()));
    this.tenantScoped =
        Set.copyOf(
            this.schemas.keySet().stream()
                .filter(module -> !RLS_EXEMPT_MODULES.contains(module))
                .toList());
  }

  /**
   * モジュールを足した値を返す。足すモジュールの名前はスキーマの名前で、{@link #RLS_EXEMPT_MODULES} になければ表をテナントの RLS で分ける。
   *
   * <p>呼ぶのはテストだけで、テスト専用の harness のモジュールを足した値を Bean にする（ADR-151）。本番のコードは {@link #PRODUCTION}
   * をそのまま使う。
   *
   * @param schema 足すモジュールのスキーマ
   * @return 元のモジュールと足したモジュールを持つ値
   */
  public ModuleRoles with(final Schema schema) {
    return new ModuleRoles(Stream.concat(schemas.values().stream(), Stream.of(schema)).toList());
  }

  /**
   * この値がロールとスキーマを持つ機能モジュールの名前。{@link #with} で足したモジュールを含む。
   *
   * <p>テストの DB のロールと突き合わせる検査（{@code SchemaInspectionTest} のモジュールのロールの検査）が読む。本番の一覧は {@link #MODULES}
   * で読む。
   */
  public Set<String> modules() {
    return schemas.keySet();
  }

  /** 業務の表をテナントの RLS で分けるモジュール。トランザクションは、テナントを束縛した呼び出しの中でだけ始める（ADR-107）。 */
  public Set<String> tenantScopedModules() {
    return tenantScoped;
  }

  /** モジュールのロール名を返す。 */
  public static String roleOf(final String module) {
    return module + ROLE_SUFFIX;
  }

  /**
   * トランザクションの名前から、切り替えるモジュールのロールを引く。
   *
   * <p>名前は {@code @Transactional} のメソッドなら {@code パッケージ.クラス.メソッド}
   * である。ベースパッケージの直下のパッケージがモジュールのとき、そのロールを返す。モジュールに属さない名前（Spring Modulith の内部、名前のない {@code
   * TransactionTemplate}）は空を返し、アプリロールのまま動かす。
   *
   * @param transactionName {@code TransactionDefinition#getName()}。名前がなければ {@code null}
   * @return モジュールのロール。モジュールが分からなければ空
   */
  public Optional<String> roleFor(final @Nullable String transactionName) {
    return moduleFor(transactionName).map(ModuleRoles::roleOf);
  }

  /**
   * モジュールのロールで動かすトランザクションの名前を返す。{@link #roleFor} は、この名前からそのモジュールのロールを引く。
   *
   * <p>CommandHandler の外から、モジュールの表をそのモジュールのロールで読み書きする共通処理（{@code IdempotencyKeyPurge}）が使う。
   *
   * @param module {@link #modules()} のモジュールの名前
   * @param operation 名前の末尾に付ける処理の名前
   * @throws IllegalArgumentException モジュールが {@link #modules()} にない場合
   */
  /* package */ String transactionNameIn(final String module, final String operation) {
    if (!schemas.containsKey(module)) {
      throw new IllegalArgumentException("module has no role: " + module);
    }
    return BASE_PACKAGE + module + "." + operation;
  }

  /**
   * トランザクションの名前のモジュールが、{@link #tenantScopedModules()} に含まれるか。
   *
   * @param transactionName {@code TransactionDefinition#getName()}。名前がなければ {@code null}
   * @return テナントを設定しないと始められないトランザクションなら {@code true}
   */
  public boolean requiresTenant(final @Nullable String transactionName) {
    return moduleFor(transactionName).filter(tenantScoped::contains).isPresent();
  }

  /**
   * キーの表を持つモジュールごとに、キーの表を引く。
   *
   * @return モジュールの名前からキーの表への対応
   * @throws IllegalArgumentException 表に列がない、または型が異なる場合
   */
  /* package */ Map<String, IdempotencyKeyTable> idempotencyKeyTables() {
    return IdempotencyKeyTable.inSchemas(schemas.values());
  }

  private Optional<String> moduleFor(final @Nullable String transactionName) {
    if (transactionName == null || !transactionName.startsWith(BASE_PACKAGE)) {
      return Optional.empty();
    }
    final String relative = transactionName.substring(BASE_PACKAGE.length());
    final int end = relative.indexOf('.');
    final String module = end < 0 ? relative : relative.substring(0, end);
    return schemas.containsKey(module) ? Optional.of(module) : Optional.empty();
  }
}

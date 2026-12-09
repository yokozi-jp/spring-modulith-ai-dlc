package com.example.demo.harness;

import com.example.demo.harness.domain.model.HarnessGateway;
import com.example.demo.jooq.DefaultCatalog;
import com.example.demo.jooq.harness.Harness;
import com.example.demo.shared.persistence.ModuleRoles;
import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import java.util.List;
import java.util.stream.Stream;
import org.jooq.Schema;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.ComponentScan.Filter;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Role;

/**
 * テスト専用の harness モジュールを、テストの文脈に載せる構成（ADR-151）。
 *
 * <p>harness はベースパッケージの直下のテストのコードにあり、本番のモジュールと同じパッケージの構成と規則で動く。トランザクションの名前からロール {@code
 * harness_module} を引き、表はテナントの RLS で分ける。本番の jar と changelog には入らない。スキーマとロールは、テストの DB
 * を作るときだけ足す（{@code InfrastructureContainers}）。
 *
 * <p>harness は、業務のモジュールを足した後も消さない。testkit の共有の部品（{@code InfrastructureContainers}、{@code
 * CommittedDatabaseTest}、{@code DatabaseTestTransactionManager}、{@code
 * CleanGeneratedTablesExtension}、{@code TableRows}）が harness のスキーマとロールを読み、リスナーの冪等性の検査の自己検査（{@code
 * ListenerIdempotencyCheckerTest}）が harness の表で規約に反するリスナーを動かすためである（ADR-151）。
 *
 * <p>Bean のクラスは {@code @TestComponent} にし、アプリの部品の走査から外す。載せるのは、この構成を {@code @Import}
 * したテストの文脈だけで、この構成が harness のパッケージの {@code @TestComponent} を走査する。本番のモジュールと同じく、Bean のクラスを
 * package-private にできる。外部システムの Client は接続先の設定が要るため走査から外し、{@code HarnessGatewayModule} で別に載せる。
 */
@TestConfiguration(proxyBeanMethods = false)
@ComponentScan(
    basePackageClasses = HarnessModule.class,
    useDefaultFilters = false,
    includeFilters = @Filter(TestComponent.class),
    excludeFilters = {
      @Filter(Configuration.class),
      @Filter(type = FilterType.ASSIGNABLE_TYPE, classes = HarnessGateway.class)
    })
public class HarnessModule {

  /** モジュールの名前。スキーマの名前と同じである。 */
  public static final String MODULE = Harness.HARNESS.getName();

  /** 本番のモジュールに harness を足した値。 */
  public static final ModuleRoles MODULE_ROLES = ModuleRoles.PRODUCTION.with(Harness.HARNESS);

  /** テストの DB のスキーマ。本番の jOOQ のカタログのスキーマに harness を足す。 */
  public static final List<Schema> SCHEMAS =
      Stream.concat(
              DefaultCatalog.DEFAULT_CATALOG.getSchemas().stream(), Stream.of(Harness.HARNESS))
          .toList();

  /** harness の changelog のクラスパス上の位置。 */
  public static final String CHANGELOG = "db/harness/db.changelog-harness.yaml";

  /** リスナーの冪等性の検査の自己検査のプローブのパッケージ。規約に反するリスナーと、harness の表の集約を宣言する。 */
  private static final String PROBES = HarnessModule.class.getPackageName() + ".idempotencycheck";

  /**
   * harness のモジュールのクラスを ArchUnit で読む。本番のクラスと同じ規則で検査する対象である。
   *
   * <p>テストのクラス（名前が {@code Test} で終わるクラスとその入れ子のクラス）と、プローブのパッケージ {@code idempotencycheck} は読まない。
   */
  public static JavaClasses moduleClasses() {
    return new ClassFileImporter()
        .importPackagesOf(HarnessModule.class)
        .that(DescribedPredicate.describe("harness のモジュールのクラス", HarnessModule::isModuleClass));
  }

  private static boolean isModuleClass(final JavaClass type) {
    final boolean probe =
        type.getPackageName().equals(PROBES) || type.getPackageName().startsWith(PROBES + ".");
    return !probe && !type.getName().split("\\$", 2)[0].endsWith("Test");
  }

  /** 本番の {@code ModuleRoles} の Bean の代わりに、harness を足した値を使わせる。 */
  @Bean
  @Primary
  @Role(BeanDefinition.ROLE_INFRASTRUCTURE)
  /* package */ ModuleRoles harnessModuleRoles() {
    return MODULE_ROLES;
  }
}

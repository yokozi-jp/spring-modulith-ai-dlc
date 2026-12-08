package com.example.demo.harness;

import com.example.demo.jooq.DefaultCatalog;
import com.example.demo.jooq.harness.Harness;
import com.example.demo.shared.persistence.ModuleRoles;
import java.util.List;
import java.util.stream.Stream;
import org.jooq.Schema;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Role;

/**
 * テスト専用の harness モジュールを、テストの文脈に載せる構成（ADR-151）。
 *
 * <p>harness はベースパッケージの直下のテストのコードにあり、本番のモジュールと同じ規則で動く。トランザクションの名前からロール {@code harness_module}
 * を引き、表はテナントの RLS で分ける。本番の jar と changelog には入らない。スキーマとロールは、テストの DB を作るときだけ足す（{@code
 * InfrastructureContainers}）。
 *
 * <p>Bean のクラスは {@code @TestComponent} にし、Spring Boot のテストの部品の走査から外す。載せるのは、この構成を {@code @Import}
 * したテストの文脈だけである。外部システムの Client は、接続先の設定が要るため {@link HarnessGatewayModule} で別に載せる。
 */
@TestConfiguration(proxyBeanMethods = false)
@Import({
  LedgerController.class,
  LedgerQueries.class,
  LedgerOpenedListener.class,
  RecordLedgerEntryCommandHandler.class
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

  /** 本番の {@code ModuleRoles} の Bean の代わりに、harness を足した値を使わせる。 */
  @Bean
  @Primary
  @Role(BeanDefinition.ROLE_INFRASTRUCTURE)
  /* package */ ModuleRoles harnessModuleRoles() {
    return MODULE_ROLES;
  }
}

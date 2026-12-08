package com.example.demo.shared.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.example.demo.DemoApplication;
import com.example.demo.harness.HarnessModule;
import com.example.demo.jooq.DefaultCatalog;
import com.example.demo.jooq.harness.Harness;
import com.example.demo.testkit.InfrastructureContainers;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import org.jooq.Schema;
import org.jooq.impl.DSL;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.modulith.core.ApplicationModules;

/** トランザクションの名前から、切り替えるモジュールのロールを引く規則を確かめる。 */
class ModuleRolesTest {

  @ParameterizedTest(name = "{0} は {1} のロールで動く")
  @CsvSource({
    "com.example.demo.tenancy.application.ChangeMemberRoleCommandHandler.handle, tenancy_module",
    "com.example.demo.tenancy.Transactions.run, tenancy_module",
    "com.example.demo.harness.application.RecordLedgerEntryCommandHandler.handle, harness_module",
    "com.example.demo.harness.application.LedgerOpenedListener.on, harness_module",
    "com.example.demo.harness.infrastructure.persistence.JooqLedgerRepositoryTest, harness_module"
  })
  @DisplayName("モジュールのパッケージの名前は、そのモジュールのロールを引く")
  void resolvesModuleRole(final String transactionName, final String role) {
    assertThat(HarnessModule.MODULE_ROLES.roleFor(transactionName)).contains(role);
  }

  @ParameterizedTest(name = "{0} はアプリロールのまま動く")
  @CsvSource({
    "com.example.demo.shared.eventresubmission.EventPublicationResubmitter.run",
    "com.example.demo.platform.error.ApiExceptionHandler.handle",
    "com.example.demo.DemoApplication.main",
    "com.example.demo.tenancyextra.Other.run",
    "org.springframework.modulith.events.jdbc.JdbcEventPublicationRepository.markCompleted",
    "tenancy.application.X.y"
  })
  @DisplayName("モジュールでない名前は、ロールを引かない")
  void doesNotResolveNonModuleNames(final String transactionName) {
    assertThat(HarnessModule.MODULE_ROLES.roleFor(transactionName)).isEmpty();
  }

  @ParameterizedTest(name = "{0} はテナントが要る: {1}")
  @CsvSource({
    "com.example.demo.harness.application.HarnessQueryService.ledgers, true",
    "com.example.demo.harness.application.RecordLedgerEntryCommandHandler.handle, true",
    "com.example.demo.harness.application.LedgerOpenedListener.on, true",
    "com.example.demo.tenancy.application.SignInUserCommandHandler.handle, false",
    "com.example.demo.shared.eventresubmission.EventPublicationResubmitter.run, false",
    "org.springframework.modulith.events.jdbc.JdbcEventPublicationRepository.markCompleted, false"
  })
  @DisplayName("業務の表を持つモジュールの名前だけが、テナントを要する")
  void requiresTenantOnlyForBusinessModules(final String transactionName, final boolean required) {
    assertThat(HarnessModule.MODULE_ROLES.requiresTenant(transactionName)).isEqualTo(required);
  }

  @Test
  @DisplayName("モジュールのロールで動かすトランザクションの名前は、そのモジュールのロールを引き、モジュールでない名前は作らない")
  void transactionNameInResolvesModuleRole() {
    final ModuleRoles roles = HarnessModule.MODULE_ROLES;
    for (final String module : roles.modules()) {
      final String name = roles.transactionNameIn(module, "IdempotencyKeyPurge");
      assertThat(roles.roleFor(name)).as(name).contains(ModuleRoles.roleOf(module));
      assertThat(roles.requiresTenant(name))
          .as(name)
          .isEqualTo(roles.tenantScopedModules().contains(module));
    }
    assertThat(roles.tenantScopedModules()).containsExactly("harness");
    assertThatThrownBy(() -> roles.transactionNameIn("modulith", "IdempotencyKeyPurge"))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  @DisplayName("足したモジュールは、本番のモジュールと同じ規則でロールを引き、テナントを要し、本番の値は変えない")
  void withAddsTenantScopedModule() {
    final ModuleRoles roles = ModuleRoles.PRODUCTION.with(Harness.HARNESS);
    final String name =
        "com.example.demo.harness.application.RecordLedgerEntryCommandHandler.handle";

    assertThat(roles.modules()).containsAll(ModuleRoles.MODULES).contains("harness");
    assertThat(roles.roleFor(name)).contains("harness_module");
    assertThat(roles.requiresTenant(name)).isTrue();
    assertThat(roles.idempotencyKeyTables()).containsKey("harness");
    assertThat(ModuleRoles.PRODUCTION.roleFor(name)).isEmpty();
    assertThat(ModuleRoles.PRODUCTION.modules()).isEqualTo(ModuleRoles.MODULES);
  }

  @Test
  @DisplayName("キーの表を持たないモジュールは、ロールを引くが、キーの表を引かない")
  void moduleWithoutKeyTableHasNoKeyTable() {
    final ModuleRoles roles = HarnessModule.MODULE_ROLES.with(DSL.schema(DSL.name("reports")));

    assertThat(roles.roleFor("com.example.demo.reports.ReportQueries.list"))
        .contains("reports_module");
    assertThat(roles.idempotencyKeyTables()).containsOnlyKeys("tenancy", "harness");
  }

  @Test
  @DisplayName("名前のないトランザクションは、ロールを引かず、テナントも要さない")
  void doesNotResolveMissingName() {
    assertThat(ModuleRoles.PRODUCTION.roleFor(null)).isEqualTo(Optional.empty());
    assertThat(ModuleRoles.PRODUCTION.requiresTenant(null)).isFalse();
  }

  @Test
  @DisplayName("モジュールの一覧は、modulith を除く jOOQ のスキーマと同じで、どれも Spring Modulith のモジュールである")
  void modulesMatchGeneratedSchemas() {
    final Set<String> schemas =
        DefaultCatalog.DEFAULT_CATALOG.getSchemas().stream()
            .map(Schema::getName)
            .filter(name -> !"modulith".equals(name))
            .collect(Collectors.toSet());
    final Set<String> applicationModules =
        ApplicationModules.of(DemoApplication.class).stream()
            .map(module -> module.getIdentifier().toString())
            .collect(Collectors.toSet());

    assertThat(ModuleRoles.MODULES).isEqualTo(schemas);
    assertThat(applicationModules).containsAll(ModuleRoles.MODULES);
  }

  @Test
  @DisplayName("モジュールの一覧は、ロールを作る手順の一覧と同じである")
  void modulesMatchRoleCreationScript() throws java.io.IOException {
    final String script =
        java.nio.file.Files.readString(
            java.nio.file.Path.of("..", "docker", "initdb", "03-create-module-roles.sh"));

    final java.util.regex.Matcher matcher = InfrastructureContainers.MODULES_LINE.matcher(script);

    assertThat(matcher.find()).as("03-create-module-roles.sh の modules=").isTrue();
    assertThat(Set.of(matcher.group(1).split(" "))).isEqualTo(ModuleRoles.MODULES);
  }
}

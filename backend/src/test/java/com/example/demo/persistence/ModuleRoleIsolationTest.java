package com.example.demo.persistence;

import static com.example.demo.jooq.harness.Harness.T_LEDGER;
import static com.example.demo.jooq.modulith.Tables.EVENT_PUBLICATION;
import static com.example.demo.jooq.tenancy.Tables.M_TENANT;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.catchThrowable;

import com.example.demo.harness.HarnessModule;
import com.example.demo.testkit.AsModule;
import com.example.demo.testkit.DatabaseTest;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.function.Consumer;
import org.jooq.DSLContext;
import org.jooq.Field;
import org.jooq.Table;
import org.jooq.impl.DSL;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.NestedExceptionUtils;

/**
 * モジュールのロールが、別のモジュールの表への書き込みと、依存の方向に逆らう読み取りを DB の権限エラーで止めることを確かめる（ADR-094）。
 *
 * <p>このクラスは機能モジュールの外にあるため、トランザクションの名前からはロールが決まらない。{@link AsModule} で切り替える（ADR-094、ADR-107）。
 */
@DatabaseTest
class ModuleRoleIsolationTest {

  /** テナントと所属のモジュール。 */
  private static final String TENANCY = "tenancy";

  /** tenancy に依存する、テスト専用のモジュール（ADR-151）。 */
  private static final String HARNESS = HarnessModule.MODULE;

  /** 権限エラー（insufficient_privilege）の SQLSTATE。 */
  private static final String INSUFFICIENT_PRIVILEGE = "42501";

  /** アプリロール。 */
  @Value("${spring.datasource.username}")
  private String appRole;

  /** テスト用の DB の jOOQ のコンテキスト。テストごとにロールバックする。 */
  @Autowired private DSLContext dsl;

  /** 依存の方向に沿った読み取り（harness から tenancy）と、自分のスキーマの読み書きだけが通る。 */
  private static Arguments[] reads() {
    return new Arguments[] {
      Arguments.of(TENANCY, M_TENANT, true),
      Arguments.of(TENANCY, T_LEDGER, false),
      Arguments.of(HARNESS, T_LEDGER, true),
      Arguments.of(HARNESS, M_TENANT, true),
    };
  }

  @ParameterizedTest(name = "{0} が {1} を読むと、通る: {2}")
  @MethodSource("reads")
  @DisplayName("モジュールは、自分のスキーマと依存先のスキーマだけを読める")
  void readsFollowDependencyDirection(
      final String module, final Table<?> table, final boolean allowed) {
    final Consumer<DSLContext> read = tx -> tx.fetchCount(table);

    if (allowed) {
      assertThatCode(() -> AsModule.run(dsl, module, read)).doesNotThrowAnyException();
    } else {
      assertPermissionDenied(() -> AsModule.run(dsl, module, read));
    }
  }

  /** 自分のスキーマだけに書ける。依存先のスキーマへの書き込みは、読み取りが通る場合も通らない。 */
  private static Arguments[] writes() {
    return new Arguments[] {
      Arguments.of(TENANCY, M_TENANT, true),
      Arguments.of(TENANCY, T_LEDGER, false),
      Arguments.of(HARNESS, T_LEDGER, true),
      Arguments.of(HARNESS, M_TENANT, false),
    };
  }

  @ParameterizedTest(name = "{0} が {1} を書くと、通る: {2}")
  @MethodSource("writes")
  @DisplayName("モジュールは、自分のスキーマだけに INSERT、UPDATE、DELETE できる")
  void writesStayInOwnSchema(final String module, final Table<?> table, final boolean allowed) {
    final Field<Instant> updatedAt =
        Objects.requireNonNull(table.field("updated_at", Instant.class), "updated_at");
    final List<Consumer<DSLContext>> writes =
        List.of(
            tx ->
                tx.insertInto(table, updatedAt)
                    .select(DSL.select(updatedAt).from(table).where(DSL.falseCondition()))
                    .execute(),
            tx -> tx.update(table).set(updatedAt, updatedAt).where(DSL.falseCondition()).execute(),
            tx -> tx.deleteFrom(table).where(DSL.falseCondition()).execute());

    for (final Consumer<DSLContext> write : writes) {
      if (allowed) {
        assertThatCode(() -> AsModule.run(dsl, module, write)).doesNotThrowAnyException();
      } else {
        assertPermissionDenied(() -> AsModule.run(dsl, module, write));
      }
    }
  }

  @Test
  @DisplayName("ロールを切り替えないアプリロールは、業務のスキーマを読み書きできない")
  void appRoleCannotTouchBusinessSchemas() {
    assertPermissionDenied(() -> dsl.transaction(cfg -> cfg.dsl().fetchCount(M_TENANT)));
    assertPermissionDenied(() -> dsl.transaction(cfg -> cfg.dsl().fetchCount(T_LEDGER)));
    assertPermissionDenied(() ->
        dsl.transaction(
            cfg -> cfg.dsl().deleteFrom(T_LEDGER).where(DSL.falseCondition()).execute()));
  }

  @Test
  @DisplayName("アプリロールは modulith の表を読み書きできる")
  void appRoleCanUseModulithTables() {
    assertThatCode(() -> dsl.fetchCount(EVENT_PUBLICATION)).doesNotThrowAnyException();
    assertThatCode(() -> dsl.deleteFrom(EVENT_PUBLICATION).where(DSL.falseCondition()).execute())
        .doesNotThrowAnyException();
  }

  @Test
  @DisplayName("モジュールのロールは、イベントの出版の表へ INSERT だけできる")
  void moduleRolesOnlyInsertEventPublications() {
    final Consumer<DSLContext> select = tx -> tx.fetchCount(EVENT_PUBLICATION);
    final Consumer<DSLContext> update =
        tx ->
            tx.update(EVENT_PUBLICATION)
                .set(EVENT_PUBLICATION.STATUS, "x")
                .where(DSL.falseCondition())
                .execute();
    final Consumer<DSLContext> insert =
        tx ->
            tx.insertInto(EVENT_PUBLICATION)
                .set(EVENT_PUBLICATION.ID, java.util.UUID.randomUUID())
                .set(EVENT_PUBLICATION.LISTENER_ID, "isolation-test")
                .set(EVENT_PUBLICATION.EVENT_TYPE, "test.event")
                .set(EVENT_PUBLICATION.SERIALIZED_EVENT, "{}")
                .set(EVENT_PUBLICATION.PUBLICATION_DATE, Instant.parse("2026-11-18T00:00:00Z"))
                .execute();

    for (final String module : List.of(TENANCY, HARNESS)) {
      assertThatCode(() -> AsModule.run(dsl, module, insert)).as(module).doesNotThrowAnyException();
      assertPermissionDenied(() -> AsModule.run(dsl, module, select));
      assertPermissionDenied(() -> AsModule.run(dsl, module, update));
    }
  }

  @Test
  @DisplayName("モジュールのロールの本体が失敗しても、呼び出し元のトランザクションはアプリロールへ戻る")
  void roleIsRestoredAfterFailedBody() {
    assertPermissionDenied(() -> AsModule.run(dsl, TENANCY, tx -> tx.fetchCount(T_LEDGER)));

    assertThat(dsl.fetchValue("select current_user")).isEqualTo(appRole);
  }

  private static void assertPermissionDenied(final Runnable action) {
    final Throwable thrown = catchThrowable(action::run);

    assertThat(NestedExceptionUtils.getMostSpecificCause(thrown))
        .isInstanceOfSatisfying(
            SQLException.class,
            cause -> assertThat(cause.getSQLState()).isEqualTo(INSUFFICIENT_PRIVILEGE));
  }
}

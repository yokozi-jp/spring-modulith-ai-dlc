package com.example.demo;

import static com.example.demo.jooq.tenancy.Tables.M_MEMBERSHIP;
import static com.example.demo.jooq.tenancy.Tables.M_TENANT;
import static com.example.demo.jooq.tenancy.Tables.M_USER_IDENTITY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.example.demo.LocalDataSeeder.Mode;
import com.example.demo.LocalDataSeeder.Outcome;
import com.example.demo.tenancy.TenancySeeds;
import com.example.demo.testkit.AsModule;
import com.example.demo.testkit.DatabaseTest;
import java.util.List;
import java.util.Map;
import org.jooq.DSLContext;
import org.jooq.Record2;
import org.jooq.impl.DSL;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** 開発用の代表データのシーダーの、テナントと所属、再実行、環境の判定を確かめる。 */
@DatabaseTest
class LocalDataSeederTest {

  /** test-user と test-admin を所属させる発行者。 */
  private static final String ISSUER = "http://127.0.0.1:8081/realms/spring-modulith";

  /** 検証対象のシーダー。 */
  private static final LocalDataSeeder SEEDER = new LocalDataSeeder(ISSUER);

  /** テナントと所属のモジュール。 */
  private static final String TENANCY = "tenancy";

  /** テスト用の DB の jOOQ のコンテキスト。テストごとにロールバックする。 */
  @Autowired private DSLContext dsl;

  @Test
  @DisplayName("2 つのテナントと test-user と test-admin の所属を入れ、自動の投入でも明示の投入でも、何度入れても同じ内容にする")
  void seedsTenantsAndMembershipsIdempotently() {
    assertThat(SEEDER.seed(dsl, Mode.TENANCY)).isEqualTo(Outcome.TENANCY_SEEDED);
    final Map<String, List<String>> first = memberships();
    assertThat(SEEDER.seed(dsl, Mode.AUTO)).isEqualTo(Outcome.TENANCY_SEEDED);
    assertThat(SEEDER.seed(dsl, Mode.TENANCY)).isEqualTo(Outcome.TENANCY_SEEDED);

    assertThat(first)
        .isEqualTo(
            Map.of(
                TenancySeeds.TEST_USER_SUBJECT,
                List.of("サンプル商事:MEMBER", "サンプル物産:MEMBER"),
                TenancySeeds.TEST_ADMIN_SUBJECT,
                List.of("サンプル商事:ADMIN")));
    assertThat(memberships()).as("3 回目の投入の後の所属").isEqualTo(first);
  }

  @Test
  @DisplayName("目印が local か test で DB_HOST が loopback のときだけ、ローカルの環境とみなす")
  // loopback の判定を確かめるテストのデータであり、接続先の設定ではない。
  @SuppressWarnings("PMD.AvoidUsingHardCodedIP")
  void acceptsOnlyLocalEnvironment() {
    assertThat(LocalDataSeeder.isLocalEnvironment(env("local", "localhost"))).isTrue();
    assertThat(LocalDataSeeder.isLocalEnvironment(env("test", "127.0.0.1"))).isTrue();
    for (final Map<String, String> rejected :
        List.of(
            env("stg", "localhost"),
            env("local", "db.example.com"),
            Map.of("DB_HOST", "localhost"))) {
      assertThat(LocalDataSeeder.isLocalEnvironment(rejected)).isFalse();
      assertThatThrownBy(() -> LocalDataSeeder.requireLocalEnvironment(rejected))
          .isInstanceOf(IllegalStateException.class);
    }
  }

  /** 発行者 {@link #ISSUER} の subject ごとの、「テナントの名前:役割」の一覧。 */
  private Map<String, List<String>> memberships() {
    return AsModule.call(
        dsl,
        TENANCY,
        tx ->
            tx.select(
                    M_USER_IDENTITY.SUBJECT_CODE,
                    DSL.arrayAgg(
                            DSL.concat(
                                M_TENANT.TENANT_NAME, DSL.inline(":"), M_MEMBERSHIP.ROLE_TYP))
                        .orderBy(M_TENANT.TENANT_NAME))
                .from(M_MEMBERSHIP)
                .join(M_USER_IDENTITY)
                .on(M_USER_IDENTITY.USER_ID.eq(M_MEMBERSHIP.USER_ID))
                .join(M_TENANT)
                .on(M_TENANT.TENANT_ID.eq(M_MEMBERSHIP.TENANT_ID))
                .where(M_USER_IDENTITY.ISSUER_URL.eq(ISSUER))
                .groupBy(M_USER_IDENTITY.SUBJECT_CODE)
                .fetchMap(Record2::value1, row -> List.of(row.value2())));
  }

  private static Map<String, String> env(final String environment, final String host) {
    return Map.of("OTEL_DEPLOYMENT_ENVIRONMENT_NAME", environment, "DB_HOST", host);
  }
}

package com.example.demo;

import static com.example.demo.jooq.tenancy.Tables.M_MEMBERSHIP;
import static com.example.demo.jooq.tenancy.Tables.M_TENANT;

import com.example.demo.tenancy.TenancySeeds;
import com.example.demo.testkit.AsModule;
import java.net.InetAddress;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Properties;
import lombok.extern.slf4j.Slf4j;
import org.jooq.DSLContext;
import org.jooq.SQLDialect;
import org.jooq.Table;
import org.jooq.conf.Settings;
import org.jooq.impl.DSL;

/**
 * 開発用の代表データ（#114）のテナントと所属（{@link TenancySeeds}）を、ローカルかテストの DB に、足りない行だけ毎回入れる。
 *
 * <p>Gradle の {@code seedLocalData}（JavaExec、テストの runtime classpath）が {@link #main} を呼ぶ。Spring
 * を起動せず、Bean にもしないので、ほかのテストのコンテキストでは動かない。環境の確認と投入を 1 つのトランザクションで行う。
 */
@Slf4j
public final class LocalDataSeeder {

  /** 実行のモード。 */
  /* package */ enum Mode {
    /** 起動の前の自動投入。ローカルでない、接続できない、未適用のときは何もせず正常に終わる。 */
    AUTO,
    /** 明示の投入。ローカルでない、接続できない、未適用のときは失敗する。 */
    TENANCY
  }

  /** {@link #seed} の結果。 */
  /* package */ enum Outcome {
    /** テナントと所属を入れた。 */
    TENANCY_SEEDED,
    /** マイグレーションが未適用なので何もしなかった。 */
    SKIPPED_NOT_MIGRATED
  }

  /** テナントと所属の表。{@link TenancySeeds} が足りない行だけを入れる。 */
  private static final List<Table<?>> TENANCY_TABLES = List.of(M_TENANT, M_MEMBERSHIP);

  /** 環境の目印の変数名。 */
  private static final String ENVIRONMENT = "OTEL_DEPLOYMENT_ENVIRONMENT_NAME";

  /** 接続先のホストの変数名。 */
  private static final String DB_HOST = "DB_HOST";

  /** loopback の名前。 */
  private static final String LOCALHOST = "localhost";

  /** ローカルかテストの環境の目印（OTEL_DEPLOYMENT_ENVIRONMENT_NAME）の値。 */
  private static final List<String> LOCAL_ENVIRONMENTS = List.of("local", "test");

  /** 実行の SQL をログに出さない jOOQ の設定。 */
  private static final Settings SETTINGS = new Settings().withExecuteLogging(false);

  /** IdP の発行者の URL の変数名。 */
  private static final String OIDC_ISSUER_URI = "OIDC_ISSUER_URI";

  /** test-user と test-admin を所属させる、ローカルの Keycloak の発行者の URL（ID トークンの {@code iss}）。 */
  private final String issuer;

  /** IdP の発行者の URL を受け取る。 */
  /* package */ LocalDataSeeder(final String issuer) {
    this.issuer = issuer;
  }

  /** 呼ぶ側のトランザクションの中で、テナントと所属を入れる。 */
  /* package */ Outcome seed(final DSLContext dsl, final Mode mode) {
    final boolean migrated =
        TENANCY_TABLES.stream()
            .allMatch(table ->
                AsModule.callWithoutTenant(
                    dsl,
                    AsModule.moduleOf(table),
                    tx ->
                        tx.fetchValue("select to_regclass({0})::text", DSL.inline(tx.render(table)))
                            != null));
    if (!migrated) {
      if (mode == Mode.AUTO) {
        log.warn("テナントの表がないため、代表データを入れません。task be-migrate の後に実行してください");
        return Outcome.SKIPPED_NOT_MIGRATED;
      }
      throw new IllegalStateException("テナントの表がありません。task be-migrate の後に実行してください");
    }
    AsModule.callWithoutTenant(
        dsl,
        "tenancy",
        tx -> {
          TenancySeeds.insert(tx, issuer);
          return null;
        });
    return Outcome.TENANCY_SEEDED;
  }

  // ponytail: DB_HOST の loopback の判定は、SSH のポート転送で STG の DB を localhost に向けた場合を防げない。
  // その場合は目印の OTEL_DEPLOYMENT_ENVIRONMENT_NAME だけが防ぐ。防ぐ必要が出たら、接続後に DB
  // 側の目印（例：current_database()）も確かめる。
  /** 目印が local か test で、DB_HOST が loopback のときだけ true を返す。 */
  /* package */ static boolean isLocalEnvironment(final Map<String, String> env) {
    final String environment = env.get(ENVIRONMENT);
    final String host = env.get(DB_HOST);
    return environment != null
        && LOCAL_ENVIRONMENTS.contains(environment)
        && host != null
        && isLoopbackHost(host);
  }

  /** ローカルかテストの環境でなければ {@link IllegalStateException} を投げる。 */
  /* package */ static void requireLocalEnvironment(final Map<String, String> env) {
    if (!isLocalEnvironment(env)) {
      throw new IllegalStateException(
          "ローカルかテストの環境でないため実行しません: OTEL_DEPLOYMENT_ENVIRONMENT_NAME="
              + env.get(ENVIRONMENT)
              + ", DB_HOST="
              + env.get(DB_HOST));
    }
  }

  /** 引数のモード（auto、tenancy）で代表データを入れる。異常のときは例外を投げ、終了コードを 1 にする。 */
  public static void main(final String[] args) throws SQLException {
    run(args, System.getenv());
  }

  /** 指定した環境変数を使い、引数のモードに従って代表データを入れる。 */
  /* package */ static void run(final String[] args, final Map<String, String> env)
      throws SQLException {
    if (args.length == 0) {
      throw new IllegalArgumentException("引数にモード（auto、tenancy）を渡してください");
    }
    final Mode mode = Mode.valueOf(args[0].toUpperCase(Locale.ROOT));
    if (mode == Mode.AUTO && !isLocalEnvironment(env)) {
      final String environment = env.get(ENVIRONMENT);
      final String host = env.get(DB_HOST);
      log.warn(
          "ローカルかテストの環境でないため、代表データを入れません: OTEL_DEPLOYMENT_ENVIRONMENT_NAME={}, DB_HOST={}",
          environment,
          host);
      return;
    }
    requireLocalEnvironment(env);
    final String issuer = required(env, OIDC_ISSUER_URI);
    final String url = jdbcUrl(env);
    final Connection connection;
    try {
      connection = DriverManager.getConnection(url, connectionProperties(env));
    } catch (SQLException e) {
      if (mode == Mode.AUTO) {
        // getMessage はユーザー名を含みうるので出さない。
        final String sqlState = e.getSQLState();
        final String exception = e.getClass().getSimpleName();
        log.warn("DB に接続できないため、代表データを入れません: sqlState={}, exception={}", sqlState, exception);
        return;
      }
      throw e;
    }
    try (connection) {
      final Outcome outcome =
          DSL.using(connection, SQLDialect.POSTGRES, SETTINGS)
              .transactionResult(cfg -> new LocalDataSeeder(issuer).seed(cfg.dsl(), mode));
      log.info("代表データの投入の結果: {}", outcome);
    }
  }

  private static boolean isLoopbackHost(final String host) {
    if (LOCALHOST.equals(host)) {
      return true;
    }
    try {
      // 127.0.0.0/8 と ::1。DNS を引かず、名前は IllegalArgumentException になる。
      return InetAddress.ofLiteral(host).isLoopbackAddress();
    } catch (IllegalArgumentException e) {
      return false;
    }
  }

  /**
   * application.yaml の spring.datasource.url と同じ形の URL を作る。DB_URL は Gradle だけの上書きでアプリの接続先ではなく、 読むと
   * DB_HOST の判定をすり抜けるので読まない。
   */
  private static String jdbcUrl(final Map<String, String> env) {
    return "jdbc:postgresql://"
        + required(env, DB_HOST)
        + ":"
        + required(env, "DB_PORT")
        + "/"
        + required(env, "DB_NAME");
  }

  private static Properties connectionProperties(final Map<String, String> env) {
    final Properties properties = new Properties();
    properties.setProperty("user", required(env, "DB_USERNAME"));
    properties.setProperty("password", required(env, "DB_PASSWORD"));
    // 動いているアプリと行のロックで競合したときに、無期限に待たない。
    properties.setProperty(
        "options", "-c TimeZone=UTC -c lock_timeout=5000 -c statement_timeout=30000");
    return properties;
  }

  private static String required(final Map<String, String> env, final String name) {
    final String value = env.get(name);
    if (value == null || value.isEmpty()) {
      throw new IllegalStateException("環境変数 " + name + " がありません");
    }
    return value;
  }
}

package com.example.demo.architecture;

import static com.tngtech.archunit.core.domain.JavaCall.Predicates.target;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.belongToAnyOf;
import static com.tngtech.archunit.core.domain.properties.CanBeAnnotated.Predicates.annotatedWith;
import static com.tngtech.archunit.core.domain.properties.HasName.Predicates.name;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.methods;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.example.demo.DemoApplication;
import com.example.demo.LocalDataSeeder;
import com.example.demo.ordering.infrastructure.persistence.OrderSeeds;
import com.example.demo.payment.infrastructure.persistence.PaymentSeeds;
import com.example.demo.product.ProductSeeds;
import com.example.demo.testkit.BusinessSeeds;
import com.example.demo.testkit.SeedValues;
import com.example.demo.testkit.SharedTestConfiguration;
import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaAccess;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaMethod;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import java.util.Arrays;
import java.util.Calendar;
import java.util.GregorianCalendar;
import java.util.TimeZone;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Disabled;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;

/**
 * バックエンドのテストコード規約（docs/backend/testing-code-style.md）を静的に強制する。
 *
 * <p>コメントや Javadoc はバイトコードに残らないため ArchUnit では検査できない。テストの意図は、実行時に保持され レポートにも出る {@link DisplayName}
 * で明記させ、その存在をここで強制する。あわせて、可視性・命名・共有構成の {@code @Import}・禁止 API・レガシー日時型・{@code @Disabled}
 * の理由といった、規約のうち機械判定できる項目を担う。
 *
 * <p>解析対象は手書きのテストコードだけに {@link TestCodeOnly} で限定する。生成コードは対象外にする。
 */
@AnalyzeClasses(packagesOf = DemoApplication.class, importOptions = TestCodeOnly.class)
class TestConventionsArchTest {

  /** テスト規約の根拠パッケージ。レガシー日時ルールから除外する ArchUnit 定義自身の置き場所。 */
  private static final String ARCHITECTURE_PACKAGE = "com.example.demo.architecture..";

  /** テストコードの規約のパス。 */
  private static final String TESTING_CODE_STYLE_DOC = "docs/backend/testing-code-style.md";

  /** テストのメソッドとクラスを public にしない規則の理由（docs/backend/testing-code-style.md）。 */
  private static final String NOT_PUBLIC_REASON =
      "JUnit 5 は package-private のテストも実行するので public は要らず、テストを他のパッケージから使わせないため。";

  /** {@code @Disabled} の理由の規則の理由、直し方、規約。 */
  private static final String DISABLED_REASON_BECAUSE =
      "止めたテストを、なぜ止めたか分からないまま残さないため。"
          + "直し方：@Disabled(\"<停止理由>\") のように value に停止理由を書く。規約："
          + TESTING_CODE_STYLE_DOC;

  /** 固定時間の待機を表す、{@code Thread} と {@code TimeUnit} の {@code sleep}。 */
  private static final DescribedPredicate<JavaAccess<?>> FIXED_TIME_SLEEP =
      DescribedPredicate.describe(
          "Thread.sleep か TimeUnit.sleep",
          access ->
              "sleep".equals(access.getName())
                  && (access.getTargetOwner().isEquivalentTo(Thread.class)
                      || access.getTargetOwner().isEquivalentTo(TimeUnit.class)));

  /** すべての {@code @Test} メソッドに {@code @DisplayName} で検証意図を明記させる。 */
  @ArchTest
  /* package */ static final ArchRule testsMustDeclareDisplayName =
      methods()
          .that()
          .areAnnotatedWith(Test.class)
          .should()
          .beAnnotatedWith(DisplayName.class)
          .because(
              "テストの検証意図と失敗対象をレポートから分かるようにするため。"
                  + "直し方：@Test メソッドに @DisplayName(\"<検証する振る舞い>\") を付ける。"
                  + "規約："
                  + TESTING_CODE_STYLE_DOC)
          .allowEmptyShould(true);

  /** {@code @Test} メソッドはパッケージプライベートにする（JUnit 5 は public を要求しない）。 */
  @ArchTest
  /* package */ static final ArchRule testMethodsAreNotPublic =
      methods()
          .that()
          .areAnnotatedWith(Test.class)
          .should()
          .notBePublic()
          .because(
              NOT_PUBLIC_REASON
                  + "直し方：@Test メソッドの public を外し、パッケージプライベートにする。規約："
                  + TESTING_CODE_STYLE_DOC)
          .allowEmptyShould(true);

  /** {@code @Test} を持つクラスはパッケージプライベートにする。 */
  @ArchTest
  /* package */ static final ArchRule testClassesAreNotPublic =
      classes()
          .that()
          .containAnyMethodsThat(annotatedWith(Test.class))
          .should()
          .notBePublic()
          .because(
              NOT_PUBLIC_REASON
                  + "直し方：テストクラスの public を外し、パッケージプライベートにする。規約："
                  + TESTING_CODE_STYLE_DOC)
          .allowEmptyShould(true);

  /** {@code @Test} を持つクラス名は {@code Test} で終わらせ、補助クラスと区別する。 */
  @ArchTest
  /* package */ static final ArchRule testClassesEndWithTest =
      classes()
          .that()
          .containAnyMethodsThat(annotatedWith(Test.class))
          .should()
          .haveSimpleNameEndingWith("Test")
          .because(
              "テストクラスと、合成アノテーションや拡張などテストでない補助クラスを、名前で区別するため。"
                  + "直し方：@Test を持つクラスの名前を単数形の <対象>Test に変える。規約："
                  + TESTING_CODE_STYLE_DOC)
          .allowEmptyShould(true);

  /** {@code @SpringBootTest} を直接付けたクラスは共有構成を {@code @Import} してコンテキストキャッシュを効かせる。 */
  @ArchTest
  /* package */ static final ArchRule springBootTestsImportSharedConfiguration =
      classes()
          .that()
          .areAnnotatedWith(SpringBootTest.class)
          .should(importSharedTestConfiguration())
          .because(
              "フルの @SpringBootTest の構成を揃え、共有する Spring コンテキストを増やさないため。"
                  + "直し方：@Import(SharedTestConfiguration.class) を付けるか、それを内蔵する合成アノテーションを使い、"
                  + "テストごとの @Import や @MockBean で構成を分岐させない。"
                  + "規約："
                  + TESTING_CODE_STYLE_DOC)
          .allowEmptyShould(true);

  /** テストのコンテナは {@code testkit} の共有の起動だけが作る。テストクラスごとにコンテナを起動させない。 */
  @ArchTest
  /* package */ static final ArchRule containersAreStartedOnlyByTestkit =
      noClasses()
          .that()
          .resideOutsideOfPackage("com.example.demo.testkit..")
          .should()
          .dependOnClassesThat()
          .resideInAnyPackage("org.testcontainers..", "org.springframework.boot.testcontainers..")
          .because(
              "テストクラスごとにコンテナを起動すると、Spring のコンテキストのキャッシュが分かれ、起動の時間が増えるため。"
                  + "直し方：依存は testkit の InfrastructureContainers に足し、テストからは接続先の設定だけを読む。"
                  + "規約：docs/backend/testing-infrastructure.md")
          .allowEmptyShould(true);

  /** MockMvc のログインは testkit の {@code AppUsers} を通し、アプリの利用者でない既定の利用者で書き込ませない。 */
  @ArchTest
  /* package */ static final ArchRule oidcLoginComesFromTestkit =
      noClasses()
          .that()
          .resideOutsideOfPackage("com.example.demo.testkit..")
          .should()
          .callMethod(SecurityMockMvcRequestPostProcessors.class, "oidcLogin")
          .because(
              "Spring Security Test の oidcLogin() の既定の利用者は AppUserPrincipal でなく、"
                  + "書き込みで共通カラムが例外にするため。"
                  + "直し方：com.example.demo.testkit.AppUsers.oidcLogin() を使う。規約："
                  + TESTING_CODE_STYLE_DOC)
          .allowEmptyShould(true);

  /** 開発用の代表データを作るクラス。{@code LocalDataSeeder} のほかは使わない。 */
  private static final DescribedPredicate<JavaClass> DEV_SEED_CLASSES =
      belongToAnyOf(
          BusinessSeeds.class,
          SeedValues.class,
          ProductSeeds.class,
          OrderSeeds.class,
          PaymentSeeds.class);

  /** 開発用の代表データを作るクラスは、シーダー（{@code LocalDataSeeder}）だけが使う。テストは、代表データの値と件数に頼らず、必要な行を自分で入れる。 */
  @ArchTest
  /* package */ static final ArchRule devSeedDataIsUsedOnlyByLocalDataSeeder =
      noClasses()
          .that(DescribedPredicate.not(DEV_SEED_CLASSES))
          .and(DescribedPredicate.not(belongToAnyOf(LocalDataSeeder.class)))
          .and()
          .doNotHaveSimpleName("SeedValuesTest")
          .and()
          .resideOutsideOfPackage(ARCHITECTURE_PACKAGE)
          .should()
          .dependOnClassesThat(DEV_SEED_CLASSES)
          .because(
              "開発用の代表データの値や件数を変えると、それに頼るテストが落ちるため。"
                  + "直し方：テストが要る行は、TestProducts のような補助か jOOQ の insert で、そのテストが入れる。"
                  + "規約：docs/tooling/dev-workflow.md")
          .allowEmptyShould(true);

  /**
   * 名前が {@code Seeds} で終わるテストのクラスは、{@link #DEV_SEED_CLASSES} に載せる。載せ忘れると、{@link
   * #devSeedDataIsUsedOnlyByLocalDataSeeder} がそのクラスへの依存を止めない。テナントと所属の {@code TenancySeeds} と、{@code
   * TableWriter} のテストの {@code FixtureSeeds} は、代表データではないので除く。
   */
  @ArchTest
  /* package */ static final ArchRule seedsClassesAreListedAsDevSeedClasses =
      classes()
          .that()
          .haveSimpleNameEndingWith("Seeds")
          .and()
          .doNotHaveSimpleName("TenancySeeds")
          .and()
          .doNotHaveSimpleName("FixtureSeeds")
          .should(ArchCondition.from(DEV_SEED_CLASSES))
          .because(
              "代表データを作るクラスを DEV_SEED_CLASSES に載せ忘れると、テストがそのクラスに依存しても止まらないため。"
                  + "直し方：TestConventionsArchTest の DEV_SEED_CLASSES にそのクラスを足す。"
                  + "代表データではないクラスなら、この規則の除外に名前を足す。"
                  + "規約：docs/tooling/dev-workflow.md")
          .allowEmptyShould(true);

  /** {@code assertTimeoutPreemptively} を禁止する。別スレッド実行で本番経路と文脈が変わるため。 */
  @ArchTest
  /* package */ static final ArchRule assertTimeoutPreemptivelyIsNotUsed =
      noClasses()
          .should()
          .callMethodWhere(target(name("assertTimeoutPreemptively")))
          .because(
              "別スレッドで処理を実行する assertTimeoutPreemptively では、"
                  + "トランザクション、セキュリティコンテキスト、ログのコンテキストが本番経路と変わり得るため。"
                  + "直し方：イベントは Spring Modulith の Scenario で、それ以外は対象 API の期限付き条件待機か、"
                  + "非プリエンプティブな assertTimeout で待つ。"
                  + "規約："
                  + TESTING_CODE_STYLE_DOC);

  /**
   * {@code Thread.sleep} と {@code TimeUnit.sleep} を、呼び出しでもメソッド参照でも禁止する。固定時間の待ちは遅い環境で偶然に失敗するため。
   *
   * <p>所有クラスで絞るので、同名の別のメソッドは検出しない。
   */
  @ArchTest
  /* package */ static final ArchRule sleepIsNotUsedInTests =
      noClasses()
          .should()
          .accessTargetWhere(FIXED_TIME_SLEEP)
          .because(
              "固定時間の待ちは、遅い環境で偶然に失敗し、速い環境で余計に待つため。"
                  + "直し方：イベントは Spring Modulith の Scenario で、それ以外は Awaitility の"
                  + "await(\"<対象と期待>\").atMost(<期限>) で条件を待つ。規約："
                  + TESTING_CODE_STYLE_DOC);

  /** テストコードでもレガシー日時型を禁止する（型を参照する ArchUnit 定義自身がある architecture は除外）。 */
  @ArchTest
  /* package */ static final ArchRule legacyDateTimeTypesAreNotUsedInTests =
      noClasses()
          .that()
          .resideOutsideOfPackage(ARCHITECTURE_PACKAGE)
          .should()
          .dependOnClassesThat()
          .belongToAnyOf(
              java.util.Date.class,
              java.sql.Date.class,
              java.sql.Time.class,
              java.sql.Timestamp.class,
              Calendar.class,
              GregorianCalendar.class,
              TimeZone.class,
              java.text.DateFormat.class,
              java.text.SimpleDateFormat.class)
          .because(
              "絶対時刻を Instant に統一し、保存、API、ログで時刻の解釈を一つにするため。"
                  + "直し方：テストデータの絶対時刻には Instant、日付だけには LocalDate、時刻だけには LocalTime を使う。"
                  + "規約：docs/datetime/timezone-conventions.md、docs/adr/ADR-006-utc-instant-absolute-time-policy.md")
          .allowEmptyShould(true);

  /** {@code @Disabled} は無言のスキップを避けるため理由を必須にする（メソッド）。 */
  @ArchTest
  /* package */ static final ArchRule disabledTestMethodsRequireReason =
      methods()
          .that()
          .areAnnotatedWith(Disabled.class)
          .should(declareDisabledReason())
          .because(DISABLED_REASON_BECAUSE)
          .allowEmptyShould(true);

  /** {@code @Disabled} は無言のスキップを避けるため理由を必須にする（クラス）。 */
  @ArchTest
  /* package */ static final ArchRule disabledTestClassesRequireReason =
      classes()
          .that()
          .areAnnotatedWith(Disabled.class)
          .should(declareDisabledReasonOnClass())
          .because(DISABLED_REASON_BECAUSE)
          .allowEmptyShould(true);

  private static ArchCondition<JavaClass> importSharedTestConfiguration() {
    return new ArchCondition<>("import " + SharedTestConfiguration.class.getSimpleName()) {
      @Override
      public void check(final JavaClass item, final ConditionEvents events) {
        final boolean imported =
            item.isAnnotatedWith(Import.class)
                && Arrays.asList(item.getAnnotationOfType(Import.class).value())
                    .contains(SharedTestConfiguration.class);
        if (!imported) {
          events.add(
              SimpleConditionEvent.violated(
                  item,
                  item.getFullName()
                      + " は @SpringBootTest を直接付けているが "
                      + "@Import(SharedTestConfiguration.class) を持たない。"
                      + "直し方：共有構成を @Import するか、それを内蔵する合成アノテーションを使う。"));
        }
      }
    };
  }

  private static ArchCondition<JavaMethod> declareDisabledReason() {
    return new ArchCondition<>("declare a @Disabled reason") {
      @Override
      public void check(final JavaMethod item, final ConditionEvents events) {
        if (item.getAnnotationOfType(Disabled.class).value().isBlank()) {
          events.add(
              SimpleConditionEvent.violated(
                  item, item.getFullName() + " の @Disabled に理由がない。value に停止理由を書く。"));
        }
      }
    };
  }

  private static ArchCondition<JavaClass> declareDisabledReasonOnClass() {
    return new ArchCondition<>("declare a @Disabled reason") {
      @Override
      public void check(final JavaClass item, final ConditionEvents events) {
        if (item.getAnnotationOfType(Disabled.class).value().isBlank()) {
          events.add(
              SimpleConditionEvent.violated(
                  item, item.getFullName() + " の @Disabled に理由がない。value に停止理由を書く。"));
        }
      }
    };
  }
}

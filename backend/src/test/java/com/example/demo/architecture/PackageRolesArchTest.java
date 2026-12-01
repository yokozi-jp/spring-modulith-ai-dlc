package com.example.demo.architecture;

import static com.example.demo.architecture.PackageByFeatureOnionArchitectureTest.PACKAGE_LAYOUT_ADR;
import static com.tngtech.archunit.base.DescribedPredicate.not;
import static com.tngtech.archunit.base.DescribedPredicate.or;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.simpleNameEndingWith;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.simpleNameStartingWith;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;

import com.example.demo.DemoApplication;
import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaModifier;
import com.tngtech.archunit.core.domain.PackageMatcher;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.CompositeArchRule;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;

/**
 * 型を置けるパッケージと、パッケージごとに置ける型の名前をプロダクションコードへ強制する。
 *
 * <p>{@code classesResideInKnownPackages} がパッケージの一覧を閉じ、{@code packagesHoldOnlyTheirRoles}
 * が一覧のうち表に載せたパッケージの型の名前を閉じる。基底パッケージを含む規則は {@code xxxRule(basePackage)} のファクトリで組み立て、{@link
 * ArchitectureRuleFixtureTest} がフィクスチャのパッケージで同じ規則を再利用する。
 */
// ArchUnit の JUnit 5 エンジンが @ArchTest フィールドを読むため、規則ファクトリだけを持つクラスでもユーティリティクラスにしない。
// 表の行は名前の述語を並べるため、述語の組み立てを静的 import で読む。
@SuppressWarnings({
  "PMD.TestClassWithoutTestCases",
  "PMD.TooManyStaticImports",
  "PMD.UseUtilityClass"
})
@AnalyzeClasses(packagesOf = DemoApplication.class, importOptions = ProductionCodeOnly.class)
class PackageRolesArchTest {

  /** プロダクションコードの基底パッケージ。 */
  private static final String BASE_PACKAGE = DemoApplication.class.getPackageName();

  /** パッケージの宣言だけを持つクラスの単純名。 */
  private static final String PACKAGE_INFO = "package-info";

  /**
   * 機能モジュールに置けるパッケージの、基底パッケージより後ろ。{@code *} はモジュールの名前を表す。
   *
   * <p>業務のバッチの {@code batch} は、Issue #667 が名前の決まりと一緒に足す。
   */
  private static final List<String> MODULE_PACKAGES =
      List.of(
          ".*",
          ".*.domain.model",
          ".*.domain.service",
          ".*.application",
          ".*.presentation.web",
          ".*.presentation.web.request",
          ".*.presentation.web.response",
          ".*.presentation.security",
          ".*.infrastructure.persistence",
          ".*.infrastructure.client");

  /** platform に置けるパッケージの、基底パッケージより後ろ。platform のルートには package-info だけを置く。 */
  private static final List<String> PLATFORM_PACKAGES =
      List.of(".platform.security", ".platform.web", ".platform.error", ".platform.observability");

  /** platform の設定のパッケージに置ける型の名前。 */
  private static final DescribedPredicate<JavaClass> PLATFORM_ROLES =
      or(
          simpleNameEndingWith("Config"),
          simpleNameEndingWith("Filter"),
          simpleNameEndingWith("Handler"),
          simpleNameEndingWith("Initializer"),
          simpleNameEndingWith("Convention"),
          simpleNameEndingWith("Support"));

  /**
   * 型の名前を決めたパッケージと、そこに置ける型の名前の表。
   *
   * <p>表にない一覧のパッケージ（基底パッケージ、モジュールのルート、{@code domain.service}、{@code presentation.security}、{@code
   * platform.error}）は名前を縛らず、ほかの規則が形を見る。
   */
  private static final List<PackageRole> PACKAGE_ROLES =
      List.of(
          new PackageRole(
              ".*.presentation.web",
              or(simpleNameEndingWith("Controller"), simpleNameEndingWith("Paths"))),
          new PackageRole(".*.presentation.web.request", simpleNameEndingWith("Request")),
          new PackageRole(".*.presentation.web.response", simpleNameEndingWith("Response")),
          new PackageRole(
              ".*.application",
              or(
                  simpleNameEndingWith("Command"),
                  simpleNameEndingWith("CommandHandler"),
                  simpleNameEndingWith("Result"),
                  simpleNameEndingWith("QueryService"),
                  simpleNameEndingWith("Listener"))),
          new PackageRole(
              ".*.domain.model",
              not(
                  or(
                      simpleNameEndingWith("Controller"),
                      simpleNameEndingWith("Handler"),
                      simpleNameEndingWith("Config"),
                      simpleNameEndingWith("Client"),
                      simpleNameStartingWith("Jooq")))),
          new PackageRole(
              ".*.infrastructure.persistence",
              simpleNameStartingWith("Jooq").and(simpleNameEndingWith("Repository"))),
          new PackageRole(
              ".*.infrastructure.client",
              or(
                  simpleNameEndingWith("Client"),
                  simpleNameEndingWith("Config"),
                  simpleNameEndingWith("Predicate"))),
          new PackageRole(".platform.security", PLATFORM_ROLES),
          new PackageRole(".platform.web", PLATFORM_ROLES),
          new PackageRole(".platform.observability", PLATFORM_ROLES));

  /** 型を、基底パッケージ、モジュールの一覧のパッケージ、platform の一覧のパッケージのどれかに置く。 */
  @ArchTest
  /* package */ static final ArchRule classesResideInKnownPackages =
      classesResideInKnownPackagesRule(BASE_PACKAGE);

  /** 表に載せたパッケージには、そのパッケージの役割の名前の型だけを置く。 */
  @ArchTest
  /* package */ static final ArchRule packagesHoldOnlyTheirRoles =
      packagesHoldOnlyTheirRolesRule(BASE_PACKAGE);

  /**
   * {@code shared} と jOOQ の生成コードを除く型を、基底パッケージ、{@link #MODULE_PACKAGES}、{@link #PLATFORM_PACKAGES}
   * のどれかに限る規則を組み立てる。
   *
   * <p>モジュールの名前の {@code *} は {@code platform} にも一致するため、{@code platform} の下とそれ以外に分けて確かめる。
   * package-info は対象から除くため、platform のルートに置いてよい。
   */
  /* package */ static ArchRule classesResideInKnownPackagesRule(final String basePackage) {
    final String platform = basePackage + ".platform..";
    return CompositeArchRule.of(
            classes()
                .that()
                .resideInAPackage(basePackage + "..")
                .and()
                .resideOutsideOfPackages(
                    basePackage + ".shared..", basePackage + ".jooq..", platform)
                .and()
                .doNotHaveSimpleName(PACKAGE_INFO)
                .should()
                .resideInAnyPackage(
                    Stream.concat(
                            Stream.of(basePackage),
                            MODULE_PACKAGES.stream().map(pkg -> basePackage + pkg))
                        .toArray(String[]::new)))
        .and(
            classes()
                .that()
                .resideInAPackage(platform)
                .and()
                .doNotHaveSimpleName(PACKAGE_INFO)
                .should()
                .resideInAnyPackage(
                    PLATFORM_PACKAGES.stream()
                        .map(pkg -> basePackage + pkg)
                        .toArray(String[]::new)))
        .because(
            "パッケージの一覧を閉じ、一覧にない補助のパッケージ（application.support、presentation.web.dto、"
                + "platform.security.oidc など）に型を置いて packagesHoldOnlyTheirRoles が縛る名前を迂回させないため。"
                + "直し方：型を、規則の説明が示すパッケージのどれかへ移す。"
                + "新しい種類のパッケージは、先に docs/backend/architecture.md のパッケージ構成に足してから、"
                + "この規則の一覧と packagesHoldOnlyTheirRoles の表に足す"
                + "（業務のバッチの batch は Issue #667 が足すため、それまで置けない）。"
                + "規約：docs/backend/architecture.md、"
                + PACKAGE_LAYOUT_ADR);
  }

  /** 表（{@link #PACKAGE_ROLES}）のパッケージの型を、そのパッケージの役割の名前に限る規則を組み立てる。 */
  /* package */ static ArchRule packagesHoldOnlyTheirRolesRule(final String basePackage) {
    return classes()
        .that()
        .areTopLevelClasses()
        .and()
        .doNotHaveSimpleName(PACKAGE_INFO)
        .and(
            DescribedPredicate.describe(
                "are public or Spring beans",
                (JavaClass javaClass) ->
                    javaClass.getModifiers().contains(JavaModifier.PUBLIC)
                        || javaClass.isMetaAnnotatedWith(Component.class)))
        .should(roleNameOfTheirPackage(basePackage))
        .allowEmptyShould(true)
        .because(
            "パッケージの名前だけで中の型の役割が分かり、機能を足すときに置き場所と名前を迷わないようにするため。"
                + "直し方：型の名前を失敗の文が示すパッケージの役割の名前にするか、役割に合うパッケージへ移す。"
                + "ほかのパッケージから使わない補助の型は、package-private にして Bean にしない。"
                + "規約：docs/backend/architecture.md、"
                + PACKAGE_LAYOUT_ADR);
  }

  /** 型が、置かれたパッケージの表の行の名前を持つことを求める。 */
  private static ArchCondition<JavaClass> roleNameOfTheirPackage(final String basePackage) {
    final Map<String, PackageMatcher> matchers =
        PACKAGE_ROLES.stream()
            .collect(
                Collectors.toMap(
                    PackageRole::pattern, role -> PackageMatcher.of(basePackage + role.pattern())));
    return new ArchCondition<>("have a role name of their package") {
      @Override
      public void check(final JavaClass item, final ConditionEvents events) {
        PACKAGE_ROLES.stream()
            .filter(role -> matchers.get(role.pattern()).matches(item.getPackageName()))
            .filter(role -> !role.names().test(item))
            .map(role ->
                SimpleConditionEvent.violated(
                    item,
                    "Class <"
                        + item.getName()
                        + "> は "
                        + basePackage
                        + role.pattern()
                        + " に置く名前（"
                        + role.names().getDescription()
                        + "）でない"))
            .forEach(events::add);
      }
    };
  }

  /**
   * 型の名前を決めたパッケージと、そこに置ける型の名前。
   *
   * @param pattern パッケージの ArchUnit のパターンの、基底パッケージより後ろ
   * @param names 置ける型の述語
   */
  private record PackageRole(String pattern, DescribedPredicate<JavaClass> names) {}
}

package com.example.demo.architecture;

import static com.tngtech.archunit.base.DescribedPredicate.not;
import static com.tngtech.archunit.base.DescribedPredicate.or;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.simpleName;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.simpleNameEndingWith;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.simpleNameStartingWith;
import static com.tngtech.archunit.lang.conditions.ArchConditions.have;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.library.dependencies.SlicesRuleDefinition.slices;

import com.example.demo.DemoApplication;
import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaModifier;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.CompositeArchRule;
import java.util.List;
import java.util.function.Predicate;
import java.util.stream.Stream;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.stereotype.Component;

/**
 * 型を置けるパッケージ、パッケージごとに置ける型の名前、パッケージの間の循環のなさをプロダクションコードへ強制する。
 *
 * <p>{@link #packageRoles} の表が、置けるパッケージと名前を 1 行ずつ持つ。{@code classesResideInKnownPackages}
 * は型を表のパッケージに閉じ、{@code packagesHoldOnlyTheirRoles} は行ごとに名前を縛る。基底パッケージを含む規則は {@code
 * xxxRule(basePackage)} のファクトリで組み立て、{@link ArchitectureRuleFixtureTest} がフィクスチャのパッケージで同じ規則を再利用する。
 */
// ArchUnit の JUnit 5 エンジンが @ArchTest フィールドを読むため、規則ファクトリだけを持つクラスでもユーティリティクラスにしない。
// 表の行は名前の述語を並べるため、述語の組み立てを静的 import で読む。
@SuppressWarnings({
  "PMD.TestClassWithoutTestCases",
  "PMD.TooManyStaticImports",
  "PMD.InstantiableUtilityClass"
})
@AnalyzeClasses(packagesOf = DemoApplication.class, importOptions = ProductionCodeOnly.class)
class PackageRolesArchTest {

  /** パッケージを役割で分け、platform モジュールを足すと決めた ADR のパス。 */
  /* package */ static final String ADR_145 =
      "docs/adr/ADR-145-split-packages-by-role-and-add-platform-module.md";

  /** プロダクションコードの基底パッケージ。 */
  private static final String BASE_PACKAGE = DemoApplication.class.getPackageName();

  /** パッケージの宣言だけを持つクラスの単純名。 */
  private static final String PACKAGE_INFO = "package-info";

  /** 名前を縛らない行の述語。 */
  private static final DescribedPredicate<JavaClass> ANY_NAME =
      DescribedPredicate.<JavaClass>alwaysTrue().as("any name");

  /** 名前を縛る型。パッケージの外から使える型と、Spring の Bean。 */
  private static final DescribedPredicate<JavaClass> PUBLIC_OR_BEAN =
      DescribedPredicate.describe(
          "are public or Spring beans",
          javaClass ->
              javaClass.getModifiers().contains(JavaModifier.PUBLIC)
                  || javaClass.isMetaAnnotatedWith(Component.class));

  /** shared と jOOQ の生成コードを除く型を表のパッケージのどれかに置き、基底パッケージには起動クラスだけを置く。 */
  @ArchTest
  /* package */ static final ArchRule classesResideInKnownPackages =
      classesResideInKnownPackagesRule(BASE_PACKAGE);

  /** 表のパッケージには、その行の名前の型だけを置く。 */
  @ArchTest
  /* package */ static final ArchRule packagesHoldOnlyTheirRoles =
      packagesHoldOnlyTheirRolesRule(BASE_PACKAGE);

  /** モジュールの中のパッケージの間の依存に循環を作らない。 */
  @ArchTest
  /* package */ static final ArchRule modulePackagesAreFreeOfCycles =
      modulePackagesAreFreeOfCyclesRule(BASE_PACKAGE);

  /**
   * 型を置けるパッケージと、そこに置ける型の名前の表を返す。パッケージを足すときは、この表に 1 行を足す。
   *
   * <p>パターンの {@code *} はモジュールの名前の 1 つのパッケージに一致する。{@code platform} の下の行は platform
   * の一覧に、ほかの行は機能モジュールの一覧になる。業務のバッチの {@code batch} は、Issue #667 が名前の決まりと一緒に足す。
   */
  private static List<PackageRole> packageRoles(final String basePackage) {
    final String module = basePackage + ".*";
    final String platform = basePackage + ".platform";
    final DescribedPredicate<JavaClass> platformRoles =
        or(
            endingWithAny("Config", "Filter", "Handler", "Initializer", "Convention"),
            simpleName("LocaleSupport"));
    return Stream.concat(
            Stream.of(
                new PackageRole(module, ANY_NAME),
                new PackageRole(
                    module + ".domain.model",
                    not(
                        or(
                            endingWithAny(
                                "Controller",
                                "Handler",
                                "Config",
                                "Client",
                                "Mapper",
                                "Dto",
                                "Util",
                                "Utils",
                                "Helper",
                                "Impl",
                                "Listener",
                                "Service"),
                            simpleNameStartingWith("Jooq")))),
                new PackageRole(module + ".domain.service", ANY_NAME),
                new PackageRole(
                    module + ".application",
                    endingWithAny(
                        "Command", "CommandHandler", "Result", "QueryService", "Listener")),
                new PackageRole(module + ".presentation.web", simpleNameEndingWith("Controller")),
                new PackageRole(
                    module + ".presentation.web.request", simpleNameEndingWith("Request")),
                new PackageRole(
                    module + ".presentation.web.response", simpleNameEndingWith("Response")),
                new PackageRole(
                    module + ".presentation.security",
                    not(
                        endingWithAny(
                            "Controller",
                            "Request",
                            "Response",
                            "Command",
                            "Result",
                            "Repository",
                            "Mapper",
                            "Dto",
                            "Util",
                            "Utils",
                            "Helper",
                            "Impl"))),
                new PackageRole(
                    module + ".infrastructure.persistence",
                    simpleNameStartingWith("Jooq").and(simpleNameEndingWith("Repository"))),
                new PackageRole(
                    module + ".infrastructure.client",
                    endingWithAny("Client", "Config", "Predicate")),
                new PackageRole(platform + ".error", ANY_NAME)),
            Stream.of("security", "web", "observability")
                .map(name -> new PackageRole(platform + "." + name, platformRoles)))
        .toList();
  }

  /**
   * {@code shared} と jOOQ の生成コードを除く型を、{@link #packageRoles} のパッケージのどれかに限り、基底パッケージには
   * {@code @SpringBootApplication} の起動クラスだけを置く規則を組み立てる。
   *
   * <p>モジュールの名前の {@code *} は {@code platform} にも一致するため、{@code platform} の下とそれ以外に分けて確かめる。
   * package-info は対象から除くため、基底パッケージと platform のルートに置いてよい。
   */
  /* package */ static ArchRule classesResideInKnownPackagesRule(final String basePackage) {
    final String platform = basePackage + ".platform";
    final List<String> patterns =
        packageRoles(basePackage).stream().map(PackageRole::pattern).toList();
    final Predicate<String> underPlatform = pattern -> pattern.startsWith(platform + ".");
    return CompositeArchRule.of(
            classes()
                .that()
                .resideInAPackage(basePackage)
                .and()
                .doNotHaveSimpleName(PACKAGE_INFO)
                .should()
                .beAnnotatedWith(SpringBootApplication.class)
                .allowEmptyShould(true))
        .and(
            classes()
                .that()
                .resideInAPackage(basePackage + "..")
                .and()
                .resideOutsideOfPackages(
                    basePackage,
                    basePackage + ".shared..",
                    basePackage + ".jooq..",
                    platform + "..")
                .and()
                .doNotHaveSimpleName(PACKAGE_INFO)
                .should()
                .resideInAnyPackage(
                    patterns.stream().filter(underPlatform.negate()).toArray(String[]::new)))
        .and(
            classes()
                .that()
                .resideInAPackage(platform + "..")
                .and()
                .doNotHaveSimpleName(PACKAGE_INFO)
                .should()
                .resideInAnyPackage(patterns.stream().filter(underPlatform).toArray(String[]::new)))
        .because(
            "横断の設定を platform に集め、一覧にない補助のパッケージ（application.support、presentation.web.dto、"
                + "platform.security.oidc など）に型を置いて packagesHoldOnlyTheirRoles が縛る名前を迂回させないため。"
                + "直し方：ベースパッケージには @SpringBootApplication の起動クラスだけを置き、"
                + "ほかの型は規則の説明が示すパッケージのどれかへ移す。"
                + "新しい種類のパッケージは、先に docs/backend/architecture.md のパッケージ構成に足してから、"
                + "PackageRolesArchTest の表に行を足す"
                + "（業務のバッチの batch は Issue #667 が足すため、それまで置けない）。"
                + "規約：docs/backend/architecture.md、"
                + ADR_145);
  }

  /** {@link #packageRoles} の行ごとに、そのパッケージの型をその行の名前に限る規則を組み立てる。 */
  /* package */ static ArchRule packagesHoldOnlyTheirRolesRule(final String basePackage) {
    return CompositeArchRule.of(
            packageRoles(basePackage).stream()
                .map(role ->
                    classes()
                        .that()
                        .resideInAPackage(role.pattern())
                        .and()
                        .areTopLevelClasses()
                        .and()
                        .doNotHaveSimpleName(PACKAGE_INFO)
                        .and(PUBLIC_OR_BEAN)
                        .should(
                            have(role.names())
                                .describeEventsBy((names, satisfied) ->
                                    "は "
                                        + role.pattern()
                                        + " に置く名前（"
                                        + names
                                        + "）"
                                        + (satisfied ? "である" : "でない")))
                        .allowEmptyShould(true))
                .toList())
        .because(
            "パッケージの名前だけで中の型の役割が分かり、機能を足すときに置き場所と名前を迷わないようにするため。"
                + "直し方：型の名前を失敗の文が示すパッケージの役割の名前にするか、役割に合うパッケージへ移す。"
                + "ほかのパッケージから使わない補助の型は、package-private にして Bean にしない。"
                + "規約：docs/backend/architecture.md、"
                + ADR_145);
  }

  /**
   * 基底パッケージの下の各モジュールで、モジュールのルートより下のパッケージを 1 つずつ slice にし、slice の間の依存に循環がないことを求める規則を組み立てる。
   *
   * <p>モジュールの間の循環も検出するが、それは Spring Modulith の検査も拒否する。コンパイル時の定数の参照はバイトコードに残らないため、循環に数えない。
   */
  /* package */ static ArchRule modulePackagesAreFreeOfCyclesRule(final String basePackage) {
    return slices()
        .matching(basePackage + ".(*).(**)")
        .should()
        .beFreeOfCycles()
        .because(
            "同じ層のパッケージ（presentation.web と presentation.security など）でも依存を片方向にし、"
                + "依存される側のパッケージを、依存する側を読まずに理解して変えられるようにするため。"
                + "直し方：両方のパッケージが使う型を、依存される側のパッケージへ移す"
                + "（Controller とセキュリティの規則が共に使う API のパスは presentation.security に置く）。"
                + "規約：docs/backend/architecture.md、"
                + ADR_145);
  }

  /** 単純名が {@code suffixes} のどれかで終わる型の述語を作る。 */
  private static DescribedPredicate<JavaClass> endingWithAny(final String... suffixes) {
    return or(Stream.of(suffixes).map(JavaClass.Predicates::simpleNameEndingWith).toList())
        .as("simple name ending with '%s'", String.join("', '", suffixes));
  }

  /**
   * 型を置けるパッケージと、そこに置ける型の名前。
   *
   * @param pattern パッケージの ArchUnit のパターン。基底パッケージを含み、サブパッケージを含まない
   * @param names 置ける型の名前の述語
   */
  private record PackageRole(String pattern, DescribedPredicate<JavaClass> names) {}
}

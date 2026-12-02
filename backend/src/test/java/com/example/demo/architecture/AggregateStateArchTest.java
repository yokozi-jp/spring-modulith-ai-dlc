package com.example.demo.architecture;

import static com.example.demo.architecture.ClassRoleArchTest.conventions;
import static com.example.demo.architecture.ClassRoleArchTest.outermost;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.assignableTo;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.example.demo.DemoApplication;
import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.AccessTarget;
import com.tngtech.archunit.core.domain.JavaAccess;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaFieldAccess;
import com.tngtech.archunit.core.domain.JavaModifier;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;
import java.util.Arrays;

/**
 * 集約の状態を sealed interface の record で持つ形（ADR-147）を、プロダクションコードへ強制する。
 *
 * <p>規則は {@code xxxRule(basePackage)} のファクトリで組み立て、{@link ArchitectureRuleFixtureTest}
 * がフィクスチャのパッケージで同じ規則を再利用する。
 */
// ArchUnit の JUnit 5 エンジンが @ArchTest フィールドを読むため、規則ファクトリだけを持つクラスでもユーティリティクラスにしない。
@SuppressWarnings({"PMD.TestClassWithoutTestCases", "PMD.UseUtilityClass"})
@AnalyzeClasses(packagesOf = DemoApplication.class, importOptions = ProductionCodeOnly.class)
class AggregateStateArchTest {

  /** プロダクションコードの基底パッケージ。 */
  private static final String BASE_PACKAGE = DemoApplication.class.getPackageName();

  /** 集約の規約のパス。 */
  private static final String AGGREGATE_DOC = "docs/backend/class-roles/aggregate.md";

  /** 型の設計の規約のパス。 */
  private static final String TYPE_MODELING_DOC = "docs/backend/java-type-modeling.md";

  /** 集約の状態を sealed interface の record で持つと決めた ADR のパス。 */
  private static final String ADR_147 =
      "docs/adr/ADR-147-hold-aggregate-state-in-sealed-records.md";

  /** {@code domain.model} に、名前が {@code Status} か {@code State} で終わる enum を置かない（ADR-147）。 */
  @ArchTest
  /* package */ static final ArchRule domainModelHasNoStateEnums =
      domainModelHasNoStateEnumsRule(BASE_PACKAGE);

  /** {@code domain.model} の状態の {@code kind()} を呼ぶのは、Repository の実装と QueryService だけにする（ADR-147）。 */
  @ArchTest
  /* package */ static final ArchRule stateKindIsCalledOnlyByRepositoriesAndQueryServices =
      stateKindIsCalledOnlyByRepositoriesAndQueryServicesRule(BASE_PACKAGE);

  /** 集約ルートの static の {@code restore} を呼ぶのは、Repository の実装だけにする（ADR-147）。 */
  @ArchTest
  /* package */ static final ArchRule aggregateRestoreIsCalledOnlyByRepositories =
      aggregateRestoreIsCalledOnlyByRepositoriesRule(BASE_PACKAGE);

  /** {@code domain.model} の、名前が {@code Status} か {@code State} で終わる enum を拒む規則を組み立てる。 */
  /* package */ static ArchRule domainModelHasNoStateEnumsRule(final String basePackage) {
    return noClasses()
        .that()
        .resideInAPackage(basePackage + ".*.domain.model..")
        .and()
        .areEnums()
        .should()
        .haveSimpleNameEndingWith("Status")
        .orShould()
        .haveSimpleNameEndingWith("State")
        .allowEmptyShould(true)
        .because(
            "状態を enum で持つと、状態ごとの値を @Nullable のフィールドで持つことになり、"
                + "状態を比べるガードは、状態を足しても足し忘れがコンパイルを通るため。"
                + "直し方：状態を sealed interface と、その中に入れ子にした record で持ち、"
                + "データのない状態も空の record にする。状態の種類は sealed interface の中の enum Kind にする。"
                + conventions(TYPE_MODELING_DOC, ADR_147));
  }

  /**
   * {@code infrastructure.persistence} の外の、{@code *QueryService} でないクラスから、{@code domain.model} の
   * sealed interface かそれを実装する record の {@code kind()} を呼ぶことを拒む規則を組み立てる。
   *
   * <p>{@code *QueryService} かどうかは、入れ子のクラスと無名のクラスでは最も外側のクラスの名前で決める。メソッド参照も検出する。sealed
   * かどうかはリフレクションで読む。
   */
  /* package */ static ArchRule stateKindIsCalledOnlyByRepositoriesAndQueryServicesRule(
      final String basePackage) {
    final DescribedPredicate<JavaClass> domainModel =
        resideInAPackage(basePackage + ".*.domain.model..");
    return noClasses()
        .that()
        .resideOutsideOfPackage(basePackage + ".*.infrastructure.persistence..")
        .and(
            DescribedPredicate.describe(
                "are not declared in a top-level class with simple name ending with 'QueryService'",
                (JavaClass javaClass) ->
                    !outermost(javaClass).getSimpleName().endsWith("QueryService")))
        .should()
        .accessTargetWhere(
            DescribedPredicate.describe(
                "kind() of a sealed interface in domain.model or of a record implementing one",
                (JavaAccess<?> access) ->
                    !(access instanceof JavaFieldAccess)
                        && "kind".equals(access.getName())
                        && domainModel.test(access.getTargetOwner())
                        && isSealedStateOrItsRecord(access.getTargetOwner().reflect())))
        .allowEmptyShould(true)
        .because(
            "状態の種類で分岐すると、状態を足しても分岐の足し忘れがコンパイルを通り、"
                + "状態ごとの値も読めないため。"
                + "直し方：状態による判定と遷移は、集約ルートのメソッドの中の default のない状態の switch に書き、"
                + "呼び出し側はそのメソッドを呼ぶ。kind() は、状態を列や API の文字列にする"
                + " Repository の実装と QueryService だけが呼ぶ。"
                + conventions(TYPE_MODELING_DOC, ADR_147));
  }

  /**
   * {@code infrastructure.persistence} の外から、{@code domain.model} の {@code Versioned} を実装する集約ルートの
   * static の {@code restore} を呼ぶことを拒む規則を組み立てる。メソッド参照も検出する。
   */
  /* package */ static ArchRule aggregateRestoreIsCalledOnlyByRepositoriesRule(
      final String basePackage) {
    final DescribedPredicate<JavaClass> aggregateRoot =
        resideInAPackage(basePackage + ".*.domain.model..")
            .and(assignableTo(basePackage + ".shared.concurrency.Versioned"));
    return noClasses()
        .that()
        .resideOutsideOfPackage(basePackage + ".*.infrastructure.persistence..")
        .should()
        .accessTargetWhere(
            DescribedPredicate.describe(
                "the static restore of an aggregate root in domain.model",
                (JavaAccess<?> access) ->
                    "restore".equals(access.getName())
                        && aggregateRoot.test(access.getTargetOwner())
                        && access.getTarget() instanceof AccessTarget.CodeUnitAccessTarget target
                        && target
                            .resolveMember()
                            .map(method -> method.getModifiers().contains(JavaModifier.STATIC))
                            .orElse(false)))
        .allowEmptyShould(true)
        .because(
            "restore は組み立てた状態をそのまま受け取るため、Repository の外で呼ぶと、"
                + "遷移のメソッドの状態の switch を通らずに、任意の状態の集約を作れるため。"
                + "直し方：新しい集約は業務の動詞の static メソッド（Order.draft）で作り、"
                + "状態は集約ルートの遷移のメソッドで変え、保存済みの集約は Repository から読む。"
                + conventions(AGGREGATE_DOC, TYPE_MODELING_DOC, ADR_147));
  }

  /** 型が sealed interface か、sealed interface を実装する型かを返す。 */
  private static boolean isSealedStateOrItsRecord(final Class<?> type) {
    return (type.isInterface() && type.isSealed())
        || Arrays.stream(type.getInterfaces()).anyMatch(Class::isSealed);
  }
}

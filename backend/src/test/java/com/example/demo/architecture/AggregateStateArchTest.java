package com.example.demo.architecture;

import static com.tngtech.archunit.core.domain.JavaClass.Predicates.assignableTo;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import com.example.demo.DemoApplication;
import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaAccess;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaFieldAccess;
import com.tngtech.archunit.core.domain.JavaMethod;
import com.tngtech.archunit.core.domain.JavaModifier;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 集約の状態を sealed interface の record で持つ形（ADR-147）を、プロダクションコードへ強制する。
 *
 * <p>規則は {@code xxxRule(basePackage)} のファクトリで組み立て、{@link ArchitectureRuleFixtureTest}
 * がフィクスチャのパッケージで同じ規則を再利用する。
 */
// ArchUnit の JUnit 5 エンジンが @ArchTest フィールドを読むため、規則ファクトリだけを持つクラスでもユーティリティクラスにしない。
@SuppressWarnings({"PMD.TestClassWithoutTestCases", "PMD.InstantiableUtilityClass"})
@AnalyzeClasses(packagesOf = DemoApplication.class, importOptions = ProductionCodeOnly.class)
class AggregateStateArchTest {

  /** プロダクションコードの基底パッケージ。 */
  private static final String BASE_PACKAGE = DemoApplication.class.getPackageName();

  /** 機能モジュールの {@code domain.model} とその下のパッケージの、基底パッケージからのパターン。 */
  private static final String DOMAIN_MODEL = ".*.domain.model..";

  /** 集約の規約のパス。 */
  private static final String AGGREGATE_DOC = "docs/backend/class-roles/aggregate.md";

  /** 型の設計の規約のパス。 */
  private static final String TYPE_MODELING_DOC = "docs/backend/java-type-modeling.md";

  /** 集約の状態を sealed interface の record で持つと決めた ADR のパス。 */
  private static final String ADR_147 =
      "docs/adr/ADR-147-hold-aggregate-state-in-sealed-records.md";

  /** record のコンパイラが作る、component のアクセサのほかのメソッド。 */
  private static final Set<String> GENERATED_RECORD_METHODS =
      Set.of("toString()", "hashCode()", "equals(java.lang.Object)");

  /** {@code domain.model} に、名前が {@code Status} か {@code State} で終わる enum を置かない（ADR-147）。 */
  @ArchTest
  /* package */ static final ArchRule domainModelHasNoStateEnums =
      domainModelHasNoStateEnumsRule(BASE_PACKAGE);

  /** {@code domain.model} の状態の {@code kind()} を呼ぶのは、Repository の実装と QueryService だけにする（ADR-147）。 */
  @ArchTest
  /* package */ static final ArchRule stateKindIsCalledOnlyByRepositoriesAndQueryServices =
      stateKindIsCalledOnlyByRepositoriesAndQueryServicesRule(BASE_PACKAGE);

  /** 集約ルートの {@code restore} を呼ぶのは、Repository の実装だけにする（ADR-147）。 */
  @ArchTest
  /* package */ static final ArchRule aggregateRestoreIsCalledOnlyByRepositories =
      aggregateRestoreIsCalledOnlyByRepositoriesRule(BASE_PACKAGE);

  /** {@code domain.model} の、sealed interface を実装する record は、メソッドを持たない（ADR-147）。 */
  @ArchTest
  /* package */ static final ArchRule stateRecordsDeclareNoMethods =
      stateRecordsDeclareNoMethodsRule(BASE_PACKAGE);

  /** {@code domain.model} の、名前が {@code Status} か {@code State} で終わる enum を拒む規則を組み立てる。 */
  /* package */ static ArchRule domainModelHasNoStateEnumsRule(final String basePackage) {
    return noClasses()
        .that()
        .resideInAPackage(basePackage + DOMAIN_MODEL)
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
                + ClassRoleArchTest.conventions(TYPE_MODELING_DOC, ADR_147));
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
    final DescribedPredicate<JavaClass> domainModel = resideInAPackage(basePackage + DOMAIN_MODEL);
    return noClasses()
        .that()
        .resideOutsideOfPackage(basePackage + ".*.infrastructure.persistence..")
        .and(
            DescribedPredicate.describe(
                "are not declared in a top-level class with simple name ending with 'QueryService'",
                (JavaClass javaClass) ->
                    !ClassRoleArchTest.outermost(javaClass)
                        .getSimpleName()
                        .endsWith("QueryService")))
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
                + ClassRoleArchTest.conventions(TYPE_MODELING_DOC, ADR_147));
  }

  /**
   * {@code infrastructure.persistence} の外から、{@code domain.model} の {@code Versioned} を実装する集約ルートの
   * {@code restore} を呼ぶことを拒む規則を組み立てる。メソッド参照も検出する。
   */
  /* package */ static ArchRule aggregateRestoreIsCalledOnlyByRepositoriesRule(
      final String basePackage) {
    final DescribedPredicate<JavaClass> aggregateRoot =
        resideInAPackage(basePackage + DOMAIN_MODEL)
            .and(assignableTo(basePackage + ".shared.concurrency.Versioned"));
    return noClasses()
        .that()
        .resideOutsideOfPackage(basePackage + ".*.infrastructure.persistence..")
        .should()
        .accessTargetWhere(
            DescribedPredicate.describe(
                "restore of an aggregate root in domain.model",
                (JavaAccess<?> access) ->
                    "restore".equals(access.getName())
                        && aggregateRoot.test(access.getTargetOwner())))
        .allowEmptyShould(true)
        .because(
            "restore は組み立てた状態をそのまま受け取るため、Repository の外で呼ぶと、"
                + "遷移のメソッドの状態の switch を通らずに、任意の状態の集約を作れるため。"
                + "直し方：新しい集約は業務の動詞の static メソッド（Order.draft）で作り、"
                + "状態は集約ルートの遷移のメソッドで変え、保存済みの集約は Repository から読む。"
                + ClassRoleArchTest.conventions(AGGREGATE_DOC, TYPE_MODELING_DOC, ADR_147));
  }

  /**
   * {@code domain.model} の、sealed interface を実装する record が、component
   * のアクセサとコンパイラが作るメソッドのほかにメソッドを宣言することを拒む規則を組み立てる。
   *
   * <p>コンストラクタは対象にしない。
   */
  // ponytail: バイトコードではコンパイラが作るメソッドと手で書いた同じシグネチャのメソッドを区別できないため、
  // 手で書いたアクセサ、toString、equals、hashCode は検出しない。区別するには、ソースを読む PMD の規則にする。
  /* package */ static ArchRule stateRecordsDeclareNoMethodsRule(final String basePackage) {
    return classes()
        .that()
        .resideInAPackage(basePackage + DOMAIN_MODEL)
        .and(
            DescribedPredicate.describe(
                "are records implementing a sealed interface",
                (JavaClass javaClass) ->
                    javaClass.isRecord() && isSealedStateOrItsRecord(javaClass.reflect())))
        .should(declareOnlyRecordMethods())
        .allowEmptyShould(true)
        .because(
            "状態の record がメソッドを持つと、状態による判定や種類への対応が record ごとに散り、"
                + "どの状態で操作できるかを、操作のメソッドの状態の switch で読めなくなるため。"
                + "直し方：判定は集約ルートのメソッドの中の状態の switch に、"
                + "状態の種類への対応は sealed interface の default メソッド kind() の switch 式に移す。"
                + ClassRoleArchTest.conventions(AGGREGATE_DOC, TYPE_MODELING_DOC, ADR_147));
  }

  /** component のアクセサとコンパイラが作るメソッドのほかに、メソッドを宣言しない条件を作る。 */
  private static ArchCondition<JavaClass> declareOnlyRecordMethods() {
    return new ArchCondition<>(
        "declare no methods besides the component accessors and the methods the compiler generates") {
      @Override
      public void check(final JavaClass item, final ConditionEvents events) {
        final Set<String> allowed = new HashSet<>(GENERATED_RECORD_METHODS);
        Arrays.stream(item.reflect().getRecordComponents())
            .map(component -> component.getName() + "()")
            .forEach(allowed::add);
        item.getMethods().stream()
            .filter(method -> !method.getModifiers().contains(JavaModifier.SYNTHETIC))
            .filter(method -> !method.getModifiers().contains(JavaModifier.BRIDGE))
            .filter(method -> !allowed.contains(signature(method)))
            .map(method ->
                SimpleConditionEvent.violated(
                    method, method.getFullName() + " is declared by a state record"))
            .forEach(events::add);
      }
    };
  }

  /** メソッドの名前と引数の型の完全修飾名を、{@code equals(java.lang.Object)} の形で返す。 */
  private static String signature(final JavaMethod method) {
    return method.getName()
        + method.getRawParameterTypes().stream()
            .map(JavaClass::getName)
            .collect(Collectors.joining(",", "(", ")"));
  }

  /** 型が sealed interface か、sealed interface を実装する型かを返す。 */
  private static boolean isSealedStateOrItsRecord(final Class<?> type) {
    return (type.isInterface() && type.isSealed())
        || Arrays.stream(type.getInterfaces()).anyMatch(Class::isSealed);
  }
}

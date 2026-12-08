package com.example.demo.architecture;

import static java.util.Map.entry;
import static java.util.stream.Collectors.groupingBy;
import static java.util.stream.Collectors.toSet;
import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.DemoApplication;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.JavaField;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.lang.ArchRule;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * {@code @ArchTest} の規則を、空を許さずに（{@code allowEmptyShould(false)}）、規則を持つテストのクラスの {@link
 * AnalyzeClasses} と同じクラスで評価し、何も検査せずに通る規則を見つける。
 *
 * <p>規則は {@code allowEmptyShould(true)} を付けるため、対象のクラスが無くなっても通る。対象が無くてよい規則は {@link #ALLOWED_EMPTY}
 * に理由を付けて載せ、対象ができたら行を消す。
 */
class EmptyArchRulesTest {

  /** リスナーの規則の理由。 */
  private static final String LISTENER = "本番のクラスにリスナーがない。HarnessArchTest が harness のモジュールのクラスで確かめる";

  /** {@code @Async} の規則の理由。 */
  private static final String ASYNC =
      "本番のクラスに @Async のメソッドがない。HarnessArchTest が harness のモジュールのクラスで確かめる";

  /** domain.service を対象に含む規則の理由。 */
  private static final String DOMAIN_SERVICE =
      "本番のクラスに domain.service の型がない。ArchitectureRuleFixtureTest がフィクスチャで確かめる";

  /** {@code @Disabled} の規則の理由。 */
  private static final String NO_DISABLED_TEST = "止めたテストがなく、@Disabled を付けたテストのクラスもメソッドもない";

  /**
   * 対象が無くても通ってよい規則（{@code <クラスの単純名>.<フィールドの名前>}）と、その理由。
   *
   * <p>ponytail: 合成の規則（CompositeArchRule）と層の構造の規則は、空の行か層が一つでもあれば規則ごと空に数える。
   * ここに載せた合成の規則は、別の行が空になっても検出しない。 行ごとに確かめるときは規則を分ける。
   */
  private static final Map<String, String> ALLOWED_EMPTY =
      Map.ofEntries(
          entry("ClassRoleArchTest.listenersExposeOnlyOnAndCallOneCommandHandler", LISTENER),
          entry("ClassRoleArchTest.moduleListenerEventsAreTenantScoped", LISTENER),
          entry("ClassRoleArchTest.moduleListenersAreApplicationListeners", LISTENER),
          entry("ProxyRulesArchTest.asyncMethodsReturnVoidOrFuture", ASYNC),
          entry("PackageByFeatureOnionArchitectureTest.dependenciesPointInward", DOMAIN_SERVICE),
          entry(
              "PackageByFeatureOnionArchitectureTest.domainServicesAreAnnotatedWithService",
              DOMAIN_SERVICE),
          entry(
              "PackageByFeatureOnionArchitectureTest.domainServicesDependOnlyOnDomainAndJava",
              DOMAIN_SERVICE),
          entry("PackageRolesArchTest.packagesHoldOnlyTheirRoles", DOMAIN_SERVICE),
          entry("TestConventionsArchTest.disabledTestClassesRequireReason", NO_DISABLED_TEST),
          entry("TestConventionsArchTest.disabledTestMethodsRequireReason", NO_DISABLED_TEST));

  @Test
  @DisplayName("@ArchTest の規則は、空を許さずに評価しても通るか、対象が無くてよい理由とともに ALLOWED_EMPTY に載る")
  void everyRuleChecksSomeClassOrIsAllowedEmpty() {
    assertThat(problems(emptyRules(), ALLOWED_EMPTY)).isEmpty();
  }

  @Test
  @DisplayName("載せずに空の規則、空でないのに載る規則、理由の空の行を、規則の名前と直し方で報告する")
  void problemsNameTheRuleAndTheFix() {
    assertThat(problems(Set.of("A.empty", "A.listed"), Map.of("A.listed", "理由")))
        .singleElement()
        .asString()
        .startsWith("A.empty：")
        .contains("直し方：");
    assertThat(problems(Set.of(), Map.of("A.full", "理由")))
        .singleElement()
        .asString()
        .startsWith("A.full：")
        .contains("直し方：");
    assertThat(problems(Set.of("A.blank"), Map.of("A.blank", " ")))
        .singleElement()
        .asString()
        .startsWith("A.blank：")
        .contains("直し方：");
  }

  /** 空を許さずに評価すると失敗する規則の名前を返す。 */
  private static Set<String> emptyRules() {
    final JavaClasses testCode =
        new ClassFileImporter()
            .withImportOption(new TestCodeOnly())
            .importPackagesOf(DemoApplication.class);
    return testCode.stream()
        .flatMap(javaClass -> javaClass.getFields().stream())
        .filter(ArchTestFields::isArchRuleField)
        .collect(groupingBy(EmptyArchRulesTest::analyzeClassesOf))
        .entrySet()
        .stream()
        .flatMap(group -> {
          final JavaClasses classes = importedBy(group.getKey());
          return group.getValue().stream()
              .filter(field -> passesOnlyWhenEmptyAllowed(ArchTestFields.ruleOf(field), classes));
        })
        .map(field -> field.getOwner().getSimpleName() + "." + field.getName())
        .collect(toSet());
  }

  /**
   * 規則が、空を許すときだけ通るかを返す。空の対象は {@code evaluate} が {@link AssertionError} を投げ、optional
   * でない空の層は違反になる。元の規則にも違反があれば、元の {@code @ArchTest} が失敗するため、ここでは数えない。
   */
  private static boolean passesOnlyWhenEmptyAllowed(
      final ArchRule rule, final JavaClasses classes) {
    // OnionArchitecture の allowEmptyShould は自身を書き換えて返す。as で写さずに呼ぶと、同じ JVM で後から動く元の
    // @ArchTest まで空の層を違反にする。
    final ArchRule emptyForbidden = rule.as(rule.getDescription()).allowEmptyShould(false);
    try {
      return emptyForbidden.evaluate(classes).hasViolation()
          && !rule.evaluate(classes).hasViolation();
    } catch (AssertionError emptyShould) {
      return true;
    }
  }

  private static AnalyzeClasses analyzeClassesOf(final JavaField field) {
    final Class<?> owner = field.getOwner().reflect();
    return Objects.requireNonNull(
        owner.getAnnotation(AnalyzeClasses.class),
        () -> owner.getName() + " に @AnalyzeClasses がなく、@ArchTest の規則が動かない");
  }

  /**
   * {@link AnalyzeClasses} と同じクラスを import する。
   *
   * <p>ponytail: packages、packagesOf、importOptions だけを読む。locations か wholeClasspath
   * を使うと読むクラスが減り、規則が空に見えて失敗する側に倒れるので、使い始めたらここで読む。
   */
  private static JavaClasses importedBy(final AnalyzeClasses analyze) {
    return new ClassFileImporter(
            Arrays.stream(analyze.importOptions())
                .map(EmptyArchRulesTest::newImportOption)
                .toList())
        .importPackages(
            Stream.concat(
                    Arrays.stream(analyze.packages()),
                    Arrays.stream(analyze.packagesOf()).map(Class::getPackageName))
                .toList());
  }

  private static ImportOption newImportOption(final Class<? extends ImportOption> type) {
    try {
      return type.getDeclaredConstructor().newInstance();
    } catch (ReflectiveOperationException exception) {
      throw new IllegalStateException("ImportOption を作れない: " + type.getName(), exception);
    }
  }

  /** 空の規則と {@link #ALLOWED_EMPTY} を照らし、誤りを規則の名前で始まる文で返す。 */
  private static List<String> problems(
      final Set<String> emptyRules, final Map<String, String> allowedEmpty) {
    return Stream.of(
            emptyRules.stream()
                .filter(name -> !allowedEmpty.containsKey(name))
                .map(name ->
                    name
                        + "：対象のクラスが無く、何も検査せずに通る。"
                        + "直し方：規則の that() に合うクラスを足すか、対象が無くてよい理由を EmptyArchRulesTest の"
                        + " ALLOWED_EMPTY に1行で足す"),
            allowedEmpty.keySet().stream()
                .filter(name -> !emptyRules.contains(name))
                .map(name ->
                    name
                        + "：ALLOWED_EMPTY にあるが、空を許さずに評価しても通るか、この名前の @ArchTest の規則がない。"
                        + "直し方：ALLOWED_EMPTY から行を消す"),
            allowedEmpty.entrySet().stream()
                .filter(allowed -> allowed.getValue().isBlank())
                .map(allowed -> allowed.getKey() + "：ALLOWED_EMPTY の理由が空。直し方：対象が無くてよい理由を1行で書く"))
        .flatMap(Function.identity())
        .sorted()
        .toList();
  }
}

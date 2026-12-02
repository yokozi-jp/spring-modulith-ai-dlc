package com.example.demo.architecture;

import static com.example.demo.architecture.PackageByFeatureOnionArchitectureTest.EXTERNAL_SYSTEM_INTERFACE;
import static com.example.demo.architecture.PackageRolesArchTest.ADR_145;
import static com.tngtech.archunit.base.DescribedPredicate.not;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.assignableTo;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAnyPackage;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.simpleNameEndingWith;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.type;
import static com.tngtech.archunit.core.domain.properties.HasName.Predicates.name;
import static com.tngtech.archunit.lang.conditions.ArchConditions.be;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.methods;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noMethods;

import com.example.demo.DemoApplication;
import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.AccessTarget;
import com.tngtech.archunit.core.domain.Dependency;
import com.tngtech.archunit.core.domain.JavaAccess;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaFieldAccess;
import com.tngtech.archunit.core.domain.JavaMethod;
import com.tngtech.archunit.core.domain.JavaMethodCall;
import com.tngtech.archunit.core.domain.JavaModifier;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.CompositeArchRule;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.jooq.DSLContext;
import org.jooq.Record;
import org.jooq.impl.DefaultRecordMapper;
import org.jooq.impl.DefaultRecordUnmapper;
import org.jspecify.annotations.Nullable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.ApplicationListener;
import org.springframework.context.event.ApplicationEventMulticaster;
import org.springframework.context.event.EventListener;
import org.springframework.modulith.events.ApplicationModuleListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * クラスの役割（docs/backend/class-roles/）ごとの形と命名をプロダクションコードへ強制する。
 *
 * <p>基底パッケージを含む規則は {@code xxxRule(basePackage)} のファクトリで組み立て、{@link ArchitectureRuleFixtureTest}
 * がフィクスチャのパッケージで同じ規則を再利用する。
 */
// ArchUnit の JUnit 5 エンジンが @ArchTest フィールドを読むため、規則ファクトリだけを持つクラスでもユーティリティクラスにしない。
// 規則ごとの条件を名前の付いたメソッドに分けるため、メソッドの数は規則の数に比例する。
@SuppressWarnings({
  "PMD.TestClassWithoutTestCases",
  "PMD.TooManyMethods",
  "PMD.TooManyStaticImports",
  "PMD.UseUtilityClass"
})
@AnalyzeClasses(packagesOf = DemoApplication.class, importOptions = ProductionCodeOnly.class)
class ClassRoleArchTest {

  /** プロダクションコードの基底パッケージ。 */
  private static final String BASE_PACKAGE = DemoApplication.class.getPackageName();

  /** CommandHandler の名前の接尾辞。 */
  private static final String COMMAND_HANDLER = "CommandHandler";

  /** Listener の名前の接尾辞。 */
  private static final String LISTENER = "Listener";

  /** クラスの役割を決めた ADR のパス。 */
  private static final String ADR_050 = "docs/adr/ADR-050-define-backend-class-roles-and-naming.md";

  /** 参照の結果で状態の意味を返すと決めた ADR のパス。 */
  private static final String ADR_075 = "docs/adr/ADR-075-return-state-meaning-in-query-results.md";

  /** pgm_cd を Aspect で渡すと決めた ADR のパス。 */
  private static final String ADR_051 =
      "docs/adr/ADR-051-bind-pgm-cd-with-scoped-value-and-aspect.md";

  /** テナントをリクエストとイベントの文脈に束縛すると決めた ADR のパス。 */
  private static final String ADR_105 =
      "docs/adr/ADR-105-bind-tenant-to-request-and-event-context.md";

  /** Application のパッケージのパターン。 */
  private static final String APPLICATION_PACKAGE = "..application..";

  /** Application の {@code *Listener}。 */
  private static final DescribedPredicate<JavaClass> APPLICATION_LISTENER =
      resideInAPackage(APPLICATION_PACKAGE).and(simpleNameEndingWith(LISTENER));

  /** Application の {@code *CommandHandler}。 */
  private static final DescribedPredicate<JavaClass> APPLICATION_COMMAND_HANDLER =
      resideInAPackage(APPLICATION_PACKAGE).and(simpleNameEndingWith(COMMAND_HANDLER));

  /** 外部システムのインタフェースを実装する、{@code infrastructure.client} のクラス。 */
  private static final DescribedPredicate<JavaClass> EXTERNAL_SYSTEM_CLIENT =
      resideInAPackage("..infrastructure.client..").and(assignableTo(EXTERNAL_SYSTEM_INTERFACE));

  /** 外部システムのインタフェースを直接の依存に持つ、Application の {@code *CommandHandler}。 */
  private static final DescribedPredicate<JavaClass> COMMAND_HANDLER_USING_EXTERNAL_SYSTEM =
      APPLICATION_COMMAND_HANDLER.and(
          DescribedPredicate.describe(
              "depend on an external system interface",
              commandHandler ->
                  commandHandler.getDirectDependenciesFromSelf().stream()
                      .map(Dependency::getTargetClass)
                      .anyMatch(EXTERNAL_SYSTEM_INTERFACE)));

  /** Result の名前の末尾。 */
  private static final String RESULT = "Result";

  /** Result の役割を定めた文書のパス。 */
  private static final String RESULT_DOC = "docs/backend/class-roles/result.md";

  /** CommandHandler の規約のパス。 */
  private static final String COMMAND_HANDLER_DOC = "docs/backend/class-roles/command-handler.md";

  /** Listener の規約のパス。 */
  private static final String LISTENER_DOC = "docs/backend/class-roles/listener.md";

  /** Event の規約のパス。 */
  private static final String EVENT_DOC = "docs/backend/class-roles/event.md";

  /** jOOQ の Repository の規約のパス。 */
  private static final String JOOQ_REPOSITORY_DOC = "docs/backend/class-roles/jooq-repository.md";

  /** 集約の規約のパス。 */
  private static final String AGGREGATE_DOC = "docs/backend/class-roles/aggregate.md";

  /** 型の設計の規約のパス。 */
  private static final String TYPE_MODELING_DOC = "docs/backend/java-type-modeling.md";

  /** 集約の状態を sealed interface の record で持つと決めた ADR のパス。 */
  private static final String ADR_147 =
      "docs/adr/ADR-147-hold-aggregate-state-in-sealed-records.md";

  /** モジュールルートには record、enum、{@code *Queries} interface だけを置く。 */
  @ArchTest
  /* package */ static final ArchRule moduleRootTypesAreRecordsEnumsOrQueries =
      moduleRootTypesAreRecordsEnumsOrQueriesRule(BASE_PACKAGE);

  /** Application の {@code @Service} は役割名で終える。 */
  @ArchTest
  /* package */ static final ArchRule applicationServicesHaveRoleNames =
      classes()
          .that()
          .areAnnotatedWith(Service.class)
          .and()
          .resideInAPackage(APPLICATION_PACKAGE)
          .should()
          .haveSimpleNameEndingWith(COMMAND_HANDLER)
          .orShould()
          .haveSimpleNameEndingWith("QueryService")
          .orShould()
          .haveSimpleNameEndingWith(LISTENER)
          .allowEmptyShould(true)
          .because(
              "クラス名の接尾辞だけで、更新、参照、イベントの受信のどれかが分かるようにするため。"
                  + "直し方：状態を変えるユースケースは <UseCase>CommandHandler、"
                  + "参照は <Feature>QueryService、イベントの受信は <Event>Listener と命名する。"
                  + conventions("docs/backend/layers.md", ADR_050));

  /**
   * CommandHandler の public メソッドは {@code @Transactional} の {@code handle(<UseCase>Command)} だけにする。
   */
  @ArchTest
  /* package */ static final ArchRule commandHandlersExposeOnlyTransactionalHandle =
      classes()
          .that()
          .haveSimpleNameEndingWith(COMMAND_HANDLER)
          .should(exposeOnlyTransactionalHandle())
          .allowEmptyShould(true)
          .because(
              "複数のユースケースを一つのクラスに並べると、依存とトランザクション境界がユースケースごとに分かれず、"
                  + "クラスが大きくなるため。"
                  + "直し方：public メソッドを @Transactional を付けた "
                  + "<UseCase>Result handle(<UseCase>Command command) の一つにし、"
                  + "別のユースケースは別の CommandHandler に分ける。"
                  + conventions(COMMAND_HANDLER_DOC, ADR_050));

  /** Command と Result は Application の record にする。 */
  @ArchTest
  /* package */ static final ArchRule commandsAndResultsAreApplicationRecords =
      commandsAndResultsAreApplicationRecordsRule(BASE_PACKAGE);

  /** Result の record の component に @Nullable を付けない。 */
  @ArchTest
  /* package */ static final ArchRule resultComponentsAreNotNullable =
      resultComponentsAreNotNullableRule(BASE_PACKAGE);

  /** CommandHandler から別の CommandHandler への依存を禁止する。 */
  @ArchTest
  /* package */ static final ArchRule commandHandlersDoNotDependOnOtherCommandHandlers =
      noClasses()
          .that()
          .haveSimpleNameEndingWith(COMMAND_HANDLER)
          .should()
          .dependOnClassesThat()
          .haveSimpleNameEndingWith(COMMAND_HANDLER)
          .allowEmptyShould(true)
          .because(
              "一つのユースケースを一つのトランザクションで進めるという CommandHandler の定義を保ち、"
                  + "ユースケースが別のユースケースを呼んで連鎖する形を防ぐため。"
                  + "直し方：共通の業務規則は集約か Domain Service へ移し、"
                  + "後続の処理はイベントを発行して Listener から別の CommandHandler を呼ぶ。"
                  + conventions(COMMAND_HANDLER_DOC, ADR_050));

  /** 外部システムのインタフェースに依存する CommandHandler は、application の Listener からだけ依存される。 */
  @ArchTest
  /* package */ static final ArchRule externalSystemCommandHandlersAreDependedOnlyByListeners =
      noClasses()
          .that(not(APPLICATION_LISTENER))
          .should()
          .dependOnClassesThat(COMMAND_HANDLER_USING_EXTERNAL_SYSTEM)
          .allowEmptyShould(true)
          .because(
              "画面から呼ばれる CommandHandler のトランザクションの中で外部システムを呼ぶと、"
                  + "遅い外部の呼び出しの間トランザクションと行のロックを持ち続け、"
                  + "ロールバックしても外部の副作用が戻らないため。"
                  + "直し方：画面から呼ばれる CommandHandler は状態を保存してイベントを発行して終え、"
                  + "外部システムは、そのイベントを受けた <Event>Listener が呼ぶ CommandHandler から呼ぶ。"
                  + conventions(COMMAND_HANDLER_DOC, LISTENER_DOC, ADR_050));

  /** Listener は、イベントの配信以外の呼び出しを受けない。 */
  @ArchTest
  /* package */ static final ArchRule listenersAreNotCalled =
      noClasses()
          .should()
          .dependOnClassesThat(APPLICATION_LISTENER)
          .allowEmptyShould(true)
          .because(
              "Listener の on を CommandHandler や Controller が直接呼ぶと、"
                  + "イベント出版レジストリを通らずに呼ばれ、失敗しても再投入されず、"
                  + "externalSystemCommandHandlersAreDependedOnlyByListeners の検査も迂回できるため。"
                  + "直し方：Listener を呼ぶ代わりに、呼び出し元の CommandHandler でイベントを発行する。"
                  + conventions(LISTENER_DOC, ADR_050));

  /**
   * 外部システムのインタフェースに依存してよいのは、application の CommandHandler と、それを実装する {@code infrastructure.client}
   * のクラスだけにする。
   */
  @ArchTest
  /* package */ static final ArchRule
      externalSystemInterfacesAreUsedOnlyByCommandHandlersAndClients =
          noClasses()
              .that(not(APPLICATION_COMMAND_HANDLER).and(not(EXTERNAL_SYSTEM_CLIENT)))
              .should()
              .dependOnClassesThat(EXTERNAL_SYSTEM_INTERFACE)
              .allowEmptyShould(true)
              .because(
                  "外部システムの呼び出しを、Domain Service、QueryService、補助のクラスに散らすと、"
                      + "externalSystemCommandHandlersAreDependedOnlyByListeners が見る CommandHandler の外から、"
                      + "画面のトランザクションの中で外部システムを呼べてしまうため。"
                      + "直し方：外部システムの呼び出しを application の <UseCase>CommandHandler へ移し、Listener から呼ぶ。"
                      + conventions(
                          COMMAND_HANDLER_DOC,
                          "docs/backend/class-roles/external-system-interface.md",
                          ADR_050));

  /**
   * イベントの発行は、application の CommandHandler だけが行う。
   *
   * <p>{@code ApplicationContext} は {@link ApplicationEventPublisher} を継承するため、{@code
   * ApplicationContext} 越しの {@code publishEvent} も同じ判定で検出する。
   */
  @ArchTest
  /* package */ static final ArchRule eventPublisherIsUsedOnlyByCommandHandlers =
      noClasses()
          .that(not(APPLICATION_COMMAND_HANDLER))
          .should()
          .accessTargetWhere(
              DescribedPredicate.describe(
                  "publish an application event", ClassRoleArchTest::publishesEvent))
          .allowEmptyShould(true)
          .because(
              "イベントの発行は、保存と同じトランザクションの内側にある CommandHandler の handle に置くと決めており、"
                  + "発行を包むクラスなどの別の入口を作らないため。"
                  + "直し方：イベントの発行を application の <UseCase>CommandHandler の handle に移す。"
                  + conventions(COMMAND_HANDLER_DOC, EVENT_DOC, ADR_050));

  /** {@code @ApplicationModuleListener} は Application の {@code <Event>Listener.on} にだけ付ける。 */
  @ArchTest
  /* package */ static final ArchRule moduleListenersAreApplicationListeners =
      methods()
          .that()
          .areAnnotatedWith(ApplicationModuleListener.class)
          .should()
          .haveName("on")
          .andShould()
          .beDeclaredInClassesThat()
          .resideInAPackage(APPLICATION_PACKAGE)
          .andShould()
          .beDeclaredInClassesThat()
          .haveSimpleNameEndingWith(LISTENER)
          .allowEmptyShould(true)
          .because(
              "@ApplicationModuleListener は新しいトランザクションを開き、受信のメソッドがトランザクション境界になるため、"
                  + "境界を Application に置く。"
                  + "直し方：イベントの受信は受信側モジュールの application に置く <Event>Listener の on メソッドへ移す。"
                  + conventions(LISTENER_DOC, ADR_050));

  /** {@code @ApplicationModuleListener} の引数のイベントは {@code TenantScoped} を実装する。 */
  @ArchTest
  /* package */ static final ArchRule moduleListenerEventsAreTenantScoped =
      moduleListenerEventsAreTenantScopedRule(BASE_PACKAGE);

  /**
   * {@code TenantContext.call} を呼ぶクラスを、{@code TenantSelectionFilter}、リスナーの Aspect、期限を過ぎたキーの掃除に限る。
   */
  @ArchTest
  /* package */ static final ArchRule tenantIsBoundOnlyByAllowedCallers =
      tenantIsBoundOnlyByAllowedCallersRule(BASE_PACKAGE);

  /** {@code TenantContext.findCurrent} を呼ぶクラスを、{@code ModuleRoleTransactionManager} に限る。 */
  @ArchTest
  /* package */ static final ArchRule unboundTenantIsReadOnlyByTransactionManager =
      unboundTenantIsReadOnlyByTransactionManagerRule(BASE_PACKAGE);

  /**
   * {@code ModuleRoleTransactionManager.setLocal} を呼ぶクラスを、{@code ModuleRoleTransactionManager} に限る。
   */
  @ArchTest
  /* package */ static final ArchRule roleAndTenantAreSetOnlyByTransactionManager =
      roleAndTenantAreSetOnlyByTransactionManagerRule(BASE_PACKAGE);

  /**
   * イベントは {@code @ApplicationModuleListener} だけで受け、{@code @EventListener} と
   * {@code @TransactionalEventListener} を直接付けない。
   *
   * <p>{@code @ApplicationModuleListener} は {@code @TransactionalEventListener}
   * をメタアノテーションに持つため、対象から除く。
   */
  @ArchTest
  /* package */ static final ArchRule eventListenersAreApplicationModuleListeners =
      noMethods()
          .that()
          .areNotAnnotatedWith(ApplicationModuleListener.class)
          .should()
          .beMetaAnnotatedWith(EventListener.class)
          .because(
              "@EventListener は発行側のトランザクションの中で同期に動き、受信側の失敗が発行側の更新を巻き戻し、"
                  + "イベント出版レジストリにも残らないため。"
                  + "@TransactionalEventListener の既定の AFTER_COMMIT は、コミットを終えた発行側のトランザクションの "
                  + "afterCompletion の中で動き、失敗した受信が途中まで書いた行も暗黙にコミットされ、"
                  + "受信の例外はログに出るだけになるため。"
                  + "直し方：イベントは受信側モジュールの application に置く <Event>Listener の on で、"
                  + "@ApplicationModuleListener を付けて受ける。"
                  + conventions(LISTENER_DOC, ADR_050));

  /** イベントを {@link ApplicationListener} の実装で受けない。 */
  @ArchTest
  /* package */ static final ArchRule applicationListenerIsNotImplemented =
      noClasses()
          .should()
          .implement(ApplicationListener.class)
          .because(
              "ApplicationListener の実装は、イベントを発行した呼び出しの中で、発行側のトランザクションに加わって同期に動き、"
                  + "受信側の失敗が発行側の更新を巻き戻し、イベント出版レジストリにも残らないため。"
                  + "直し方：イベントは受信側モジュールの application に置く <Event>Listener の on で、"
                  + "@ApplicationModuleListener を付けて受ける。"
                  + conventions(LISTENER_DOC, ADR_050));

  /** Listener は {@code on} だけを公開し、1 つの CommandHandler だけを呼ぶ。 */
  @ArchTest
  /* package */ static final ArchRule listenersExposeOnlyOnAndCallOneCommandHandler =
      classes()
          .that(APPLICATION_LISTENER)
          .should(exposeOnlyOnAndCallOneCommandHandler())
          .allowEmptyShould(true)
          .because(
              "一つの on から複数の CommandHandler を呼ぶと、一つが失敗したときにイベントが再配信され、"
                  + "成功した処理も繰り返されるため。"
                  + "直し方：public メソッドを @ApplicationModuleListener を付けた void on(<Event> event) の一つにし、"
                  + "イベントから Command を作って一つの CommandHandler の handle を呼ぶ。"
                  + conventions(LISTENER_DOC, ADR_050));

  /** CommandHandler と Listener は、Java 標準の型以外のクラスを継承せず、継承も実装もさせない。 */
  @ArchTest
  /* package */ static final ArchRule commandHandlersAndListenersDoNotUseInheritance =
      classes()
          .that()
          .haveSimpleNameEndingWith(COMMAND_HANDLER)
          .or()
          .haveSimpleNameEndingWith(LISTENER)
          .should(notExtendOrBeExtended())
          .allowEmptyShould(true)
          .because(
              "PgmCdAspect の pointcut はクラスの名前で対象を決め、継承した handle と on には *_pgm_cd を束縛しないため。"
                  + "直し方：基底クラスとサブクラスをやめ、共通の処理は集約、Domain Service、"
                  + "またはコンストラクタで受け取るクラスへ移す。"
                  + conventions(COMMAND_HANDLER_DOC, LISTENER_DOC, ADR_051));

  /** application の CommandHandler と Listener は、Java 標準の型以外の interface を実装しない。 */
  @ArchTest
  /* package */ static final ArchRule commandHandlersAndListenersDoNotImplementInterfaces =
      classes()
          .that(APPLICATION_COMMAND_HANDLER.or(APPLICATION_LISTENER))
          .should()
          .notImplement(not(resideInAPackage("java..")))
          .allowEmptyShould(true)
          .because(
              "CommandHandler と Listener を interface 越しに呼ぶと、"
                  + "externalSystemCommandHandlersAreDependedOnlyByListeners と listenersAreNotCalled の"
                  + "依存の検査を迂回できるため。"
                  + "直し方：interface の実装をやめ、呼び出し側は CommandHandler か Listener の具象クラスを受け取る。"
                  + conventions(COMMAND_HANDLER_DOC, LISTENER_DOC, ADR_050));

  /**
   * Request は {@code presentation.web.request}、Response は {@code presentation.web.response} の
   * record にする。
   */
  @ArchTest
  /* package */ static final ArchRule requestsAndResponsesArePresentationWebRecords =
      requestsAndResponsesArePresentationWebRecordsRule(BASE_PACKAGE);

  /** QueryService は自モジュールの {@code *Queries} を実装し、public メソッドを読み取り専用トランザクションにする。 */
  @ArchTest
  /* package */ static final ArchRule queryServicesImplementModuleQueries =
      classes()
          .that()
          .haveSimpleNameEndingWith("QueryService")
          .should(implementModuleQueriesWithReadOnlyTransactions())
          .allowEmptyShould(true)
          .because(
              "参照の入口を <Feature>Queries に限り、読み取り専用のトランザクションで参照中の書き込みを DB に拒否させるため。"
                  + "直し方：QueryService を <モジュール>.application に置き、"
                  + "同じモジュールのルートにある <Feature>Queries を実装し、"
                  + "public メソッドすべてに @Transactional(readOnly = true) を付ける。"
                  + conventions("docs/backend/class-roles/query-service.md", ADR_050));

  /** 列と項目を対応づけるライブラリと jOOQ の {@code DefaultRecordMapper} を使わない。 */
  @ArchTest
  /* package */ static final ArchRule mappingLibrariesAreNotUsed =
      noClasses()
          .should()
          .dependOnClassesThat(
              resideInAnyPackage(
                      "org.mapstruct..",
                      "org.modelmapper..",
                      "com.github.dozermapper..",
                      "org.dozer..")
                  .or(type(DefaultRecordMapper.class))
                  .or(type(DefaultRecordUnmapper.class)))
          .because(
              "jOOQ と集約の変換を Jooq<Aggregate>Repository の select の列に収め、"
                  + "列と引数の数や型の食い違いをコンパイルで見つけるため。"
                  + "直し方：変換を Jooq<Aggregate>Repository に convertFrom、multiset、Records.mapping で書く。"
                  + conventions(JOOQ_REPOSITORY_DOC, ADR_050));

  /**
   * 名前のリフレクションで対応づける jOOQ のメソッドの名前のうち、{@code Class} を受け取るときだけ禁止するもの（ほかに名前が {@code Into}
   * で終わるメソッド）。{@code intoArray}、{@code intoSet}、{@code fetch(Field, Class)} は列の型の変換なので含めない。
   */
  private static final Set<String> JOOQ_CLASS_MAPPING_METHODS =
      Set.of("into", "intoMap", "intoGroups", "fetchMap", "fetchGroups");

  /** 名前のリフレクションで対応づける jOOQ のメソッドのうち、{@code Object} を受け取るときに禁止するもの。 */
  private static final Set<String> JOOQ_OBJECT_MAPPING_METHODS =
      Set.of("into", "from", "newRecord");

  /** jOOQ の、名前のリフレクションでの読み書きの対応づけを禁止する。 */
  @ArchTest
  /* package */ static final ArchRule jooqReflectionMappingIsNotUsed =
      noClasses()
          .should()
          .callMethodWhere(
              DescribedPredicate.describe(
                  "jOOQ の into、intoMap、intoGroups、fetchMap、fetchGroups、*Into の Class を受け取る呼び出しか、"
                      + "Record の into(Object)、from(Object)、DSLContext の newRecord(Table, Object)",
                  ClassRoleArchTest::isJooqReflectionMapping))
          .because(
              "名前のリフレクションで対応づけると、列や項目の名前を変えたときの誤りがコンパイルで見つからず、"
                  + "集約が restore と値オブジェクトの検証を通らないため。"
                  + "直し方：into(Class)、fetchInto(Class)、fetchMap(Field, Class)、from(Object) などを、"
                  + "convertFrom、fetch(Records.mapping(<Aggregate>::restore))、set(列, 値) に置き換える。"
                  + conventions(JOOQ_REPOSITORY_DOC, ADR_050));

  /** 参照の結果の状態の名前は、状態を持つモジュールの中だけで読む。 */
  @ArchTest
  /* package */ static final ArchRule queryResultStatusIsNotReadByOtherModules =
      queryResultStatusIsNotReadByOtherModulesRule(BASE_PACKAGE);

  /** {@code domain.model} に、名前が {@code Status} か {@code State} で終わる enum を置かない（ADR-147）。 */
  @ArchTest
  /* package */ static final ArchRule domainModelHasNoStateEnums =
      domainModelHasNoStateEnumsRule(BASE_PACKAGE);

  /** {@code domain.model} の状態の {@code kind()} を呼ぶのは、Repository の実装と QueryService だけにする（ADR-147）。 */
  @ArchTest
  /* package */ static final ArchRule stateKindIsReadOnlyByRepositoriesAndQueryServices =
      stateKindIsReadOnlyByRepositoriesAndQueryServicesRule(BASE_PACKAGE);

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
   * {@code infrastructure.persistence} の外の、名前が {@code QueryService} で終わらないクラスから、{@code
   * domain.model} の sealed interface かそれを実装する record の {@code kind()} を呼ぶことを拒む規則を組み立てる。
   *
   * <p>メソッド参照も検出する。sealed かどうかはリフレクションで読む。
   */
  /* package */ static ArchRule stateKindIsReadOnlyByRepositoriesAndQueryServicesRule(
      final String basePackage) {
    final DescribedPredicate<JavaClass> domainModel =
        resideInAPackage(basePackage + ".*.domain.model..");
    return noClasses()
        .that()
        .resideOutsideOfPackage(basePackage + ".*.infrastructure.persistence..")
        .and()
        .haveSimpleNameNotEndingWith("QueryService")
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

  /** 型が sealed interface か、sealed interface を実装する型かを返す。 */
  private static boolean isSealedStateOrItsRecord(final Class<?> type) {
    return (type.isInterface() && type.isSealed())
        || Arrays.stream(type.getInterfaces()).anyMatch(Class::isSealed);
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

  /**
   * 参照の結果の {@code status()} と名前が {@code Status} で終わるメソッドを、別のモジュールから呼ばない規則を組み立てる。
   *
   * <p>メソッド参照も検出する。ログに注文の状態を出す決済の {@code ChargeOrderCommandHandler} だけを除く（ADR-075）。
   */
  // ponytail: 除外はクラス単位なので、除外したクラスに状態の名前による分岐を足しても検出しない。
  // 除外を外すには、ログを状態の名前なしにするか、OrderDetails に表示用の項目を足す（ADR-075）。
  /* package */ static ArchRule queryResultStatusIsNotReadByOtherModulesRule(
      final String basePackage) {
    final String loggingException = basePackage + ".payment.application.ChargeOrderCommandHandler";
    return noClasses()
        .that(not(name(loggingException)))
        .should()
        .accessTargetWhere(
            DescribedPredicate.describe(
                "the status name of a query result owned by another module",
                (JavaAccess<?> access) -> readsOtherModuleStatus(basePackage, access)))
        .because(
            "状態の名前を文字列で比べて分岐すると、持ち主が enum の定数の名前を変えたり定数を足したりしてもコンパイルが通り、分岐だけが黙って壊れるため。"
                + "直し方：状態を持つモジュールの参照の結果に意味の項目（boolean confirmed、boolean onSale）を足し、"
                + "読む側はその項目で分岐する。"
                + conventions("docs/backend/class-roles/query-result.md", ADR_075));
  }

  /** アクセスが、別のモジュールのルートの record の状態の名前を読むかを返す。 */
  private static boolean readsOtherModuleStatus(
      final String basePackage, final JavaAccess<?> access) {
    final JavaClass owner = access.getTargetOwner();
    final String ownerPackage = owner.getPackageName();
    final String name = access.getName();
    final boolean statusOfModuleRootRecord =
        owner.isRecord()
            && ownerPackage.startsWith(basePackage + ".")
            && ownerPackage.indexOf('.', basePackage.length() + 1) < 0
            && ("status".equals(name) || name.endsWith("Status"));
    final String callerPackage = access.getOriginOwner().getPackageName();
    return statusOfModuleRootRecord
        && !callerPackage.equals(ownerPackage)
        && !callerPackage.startsWith(ownerPackage + ".");
  }

  /** アクセスが、イベントを発行するメソッドの呼び出しかを返す。 */
  private static boolean publishesEvent(final JavaAccess<?> access) {
    final JavaClass owner = access.getTarget().getOwner();
    final boolean publishes =
        "publishEvent".equals(access.getName())
            && owner.isAssignableTo(ApplicationEventPublisher.class);
    final boolean multicasts =
        "multicastEvent".equals(access.getName())
            && owner.isAssignableTo(ApplicationEventMulticaster.class);
    return publishes || multicasts;
  }

  /** {@code @ApplicationModuleListener} の引数のイベントが {@code TenantScoped} を実装する規則を組み立てる。 */
  /* package */ static ArchRule moduleListenerEventsAreTenantScopedRule(final String basePackage) {
    return methods()
        .that()
        .areAnnotatedWith(ApplicationModuleListener.class)
        .should(takeTenantScopedEvent(basePackage + ".shared.tenancy.TenantScoped"))
        .allowEmptyShould(true)
        .because(
            "TenantListenerAspect がイベントのテナントを、リスナーのトランザクションが始まる時点で束縛するため。"
                + "イベントがテナントを持たないと、非同期の処理でテナントが失われる。"
                + "直し方：イベントの record に shared.tenancy.TenantScoped を実装させ、"
                + "イベントを発行する CommandHandler が TenantContext.current() のテナントを詰める。"
                + "規約："
                + LISTENER_DOC
                + "、"
                + ADR_105);
  }

  /**
   * {@code TenantContext.call} を呼べるクラスを、{@code TenantSelectionFilter}、{@code
   * TenantListenerAspect}、{@code IdempotencyKeyPurge} の 3 つに限る規則を組み立てる。
   *
   * <p>{@code call} は呼び出しの間のテナントを切り替える。認証の権限だけを元にする filter、イベントのテナントだけを元にする Aspect、{@code
   * tenancy.m_tenant} のテナントを 1 つずつ束縛して期限を過ぎたキーを消すジョブ以外から呼ぶと、ほかのテナントの行へ触れる。メソッド参照も検出する。
   */
  /* package */ static ArchRule tenantIsBoundOnlyByAllowedCallersRule(final String basePackage) {
    final String tenantContext = basePackage + ".shared.tenancy.TenantContext";
    final Set<String> allowedCallers =
        Set.of(
            basePackage + ".tenancy.presentation.security.TenantSelectionFilter",
            basePackage + ".shared.tenancy.TenantListenerAspect",
            basePackage + ".shared.persistence.IdempotencyKeyPurge");
    return noClasses()
        .that(
            DescribedPredicate.describe(
                "are not the tenant selection filter, the listener aspect or the idempotency key purge",
                (JavaClass javaClass) -> !allowedCallers.contains(javaClass.getName())))
        .should()
        .accessTargetWhere(
            DescribedPredicate.describe(
                "TenantContext.call",
                (JavaAccess<?> access) ->
                    access.getTargetOwner().getName().equals(tenantContext)
                        && "call".equals(access.getName())))
        .because(
            "束縛を切り替える入口が増えると、認証の権限やイベントに無関係なテナントへ切り替えられ、"
                + "別のテナントの行を読み書きできるため。"
                + "直し方：業務の処理は TenantContext.current() で読むだけにする。"
                + "束縛は tenancy の TenantSelectionFilter がセッションで選んだテナントを、"
                + "TenantListenerAspect がイベントのテナントを、"
                + "IdempotencyKeyPurge が期限を過ぎたキーを消すテナントを行う。"
                + "新しい入口が要るときは、この規則の許可先と ADR-105 を先に変える。"
                + "規約：docs/backend/shared-module.md、"
                + ADR_105);
  }

  /**
   * {@code TenantContext.findCurrent} を呼べるクラスを、{@code ModuleRoleTransactionManager} だけに限る規則を組み立てる。
   */
  /* package */ static ArchRule unboundTenantIsReadOnlyByTransactionManagerRule(
      final String basePackage) {
    final String tenantContext = basePackage + ".shared.tenancy.TenantContext";
    final String transactionManager =
        basePackage + ".shared.persistence.ModuleRoleTransactionManager";
    return noClasses()
        .that(
            DescribedPredicate.describe(
                "are not the transaction manager",
                (JavaClass javaClass) -> !transactionManager.equals(javaClass.getName())))
        .should()
        .accessTargetWhere(
            DescribedPredicate.describe(
                "TenantContext.findCurrent",
                (JavaAccess<?> access) ->
                    access.getTargetOwner().getName().equals(tenantContext)
                        && "findCurrent".equals(access.getName())))
        .because(
            "findCurrent はテナントの束縛がないことを空で返し、束縛し忘れた呼び出しを、テナントのない処理として通すため。"
                + "直し方：業務の処理は TenantContext.current() で読み、束縛がなければ例外にする。"
                + "テナントのない呼び出し（Spring Modulith の内部、再投入、ShedLock）も通すのは、"
                + "トランザクションを始めるときにテナントを設定する ModuleRoleTransactionManager だけである。"
                + "規約：docs/backend/architecture-tests.md、"
                + ADR_105
                + "、docs/adr/ADR-107-isolate-tenants-with-rls-set-per-transaction.md");
  }

  /**
   * {@code ModuleRoleTransactionManager.setLocal} を呼べるクラスを、{@code ModuleRoleTransactionManager}
   * だけに限る規則を組み立てる。
   */
  /* package */ static ArchRule roleAndTenantAreSetOnlyByTransactionManagerRule(
      final String basePackage) {
    final String transactionManager =
        basePackage + ".shared.persistence.ModuleRoleTransactionManager";
    return noClasses()
        .that(
            DescribedPredicate.describe(
                "are not the transaction manager",
                (JavaClass javaClass) -> !transactionManager.equals(javaClass.getName())))
        .should()
        .accessTargetWhere(
            DescribedPredicate.describe(
                "ModuleRoleTransactionManager.setLocal",
                (JavaAccess<?> access) ->
                    access.getTargetOwner().getName().equals(transactionManager)
                        && "setLocal".equals(access.getName())))
        .because(
            "setLocal はトランザクションのロールとテナントを、トランザクションの名前と束縛によらずに変え、"
                + "モジュールのロールの権限とテナントの RLS を迂回できるため。"
                + "直し方：ロールとテナントは、トランザクションの名前と TenantContext の束縛から"
                + " ModuleRoleTransactionManager に設定させる。"
                + "規約：docs/backend/architecture-tests.md、"
                + "docs/adr/ADR-094-switch-to-module-database-roles.md、"
                + "docs/adr/ADR-107-isolate-tenants-with-rls-set-per-transaction.md");
  }

  /** モジュールルートの型を record、enum、{@code *Queries} interface に限る規則を組み立てる。 */
  /* package */ static ArchRule moduleRootTypesAreRecordsEnumsOrQueriesRule(
      final String basePackage) {
    return classes()
        .that()
        .resideInAPackage(basePackage + ".*")
        .and()
        .doNotHaveSimpleName("package-info")
        .should(
            be(
                DescribedPredicate.describe(
                    "a record, an enum, or an interface named *Queries",
                    (JavaClass javaClass) ->
                        javaClass.isRecord()
                            || javaClass.isEnum()
                            || (javaClass.isInterface()
                                && javaClass.getSimpleName().endsWith("Queries")))))
        .allowEmptyShould(true)
        .because(
            "モジュールルートは他モジュールへ公開する契約であり、他モジュールの状態は同期で変えずイベントで伝えるため。"
                + "直し方：ルートには <Feature>Queries と、参照の結果、検索条件、イベントの record と enum だけを置き、"
                + "Command と CommandHandler は application へ移す。"
                + conventions("docs/backend/architecture.md", ADR_050));
  }

  /** {@code *Command} と {@code *Result} を {@code <module>.application} の record に限る規則を組み立てる。 */
  /* package */ static ArchRule commandsAndResultsAreApplicationRecordsRule(
      final String basePackage) {
    return classes()
        .that(
            resideInAPackage(basePackage + ".*..")
                .and(not(name(basePackage + ".shared.concurrency.VersionedCommand")))
                .and(not(name(basePackage + ".shared.idempotency.IdempotentCommand")))
                .and(simpleNameEndingWith("Command").or(simpleNameEndingWith(RESULT))))
        .should(beRecordOrSealedInterfaceOfRecordsForResult())
        .andShould()
        .resideInAPackage(basePackage + ".*.application")
        .allowEmptyShould(true)
        .because(
            "Command と Result はユースケースの入出力であり、モジュールルートに置いて他モジュールから同期で呼ばせないため。"
                + "直し方：<UseCase>Command を <モジュール>.application の record にする。<UseCase>Result は record か、許可された型がすべて record の sealed interface にする。"
                + conventions("docs/backend/class-roles/command.md", RESULT_DOC, ADR_050));
  }

  /** {@code *Result}（入れ子の record を含む）の record の component に {@code @Nullable} を付けない規則を組み立てる。 */
  /* package */ static ArchRule resultComponentsAreNotNullableRule(final String basePackage) {
    return classes()
        .that(
            resideInAPackage(basePackage + ".*.application")
                .and(
                    DescribedPredicate.describe(
                        "a record nested in or named *Result", ClassRoleArchTest::isResultRecord)))
        .should(noNullableRecordComponent())
        .allowEmptyShould(true)
        .because(
            "@Nullable の component を並べて、どれかが入ることを約束にする record は、場合ごとの型より読み手に分岐を残すため。"
                + "直し方：場合ごとに record を作り、<UseCase>Result を sealed interface にする。"
                + conventions(RESULT_DOC, ADR_050));
  }

  private static boolean isResultRecord(final JavaClass javaClass) {
    if (!javaClass.isRecord()) {
      return false;
    }
    JavaClass outermost = javaClass;
    while (outermost.getEnclosingClass().isPresent()) {
      outermost = outermost.getEnclosingClass().get();
    }
    return outermost.getSimpleName().endsWith(RESULT);
  }

  private static ArchCondition<JavaClass> noNullableRecordComponent() {
    return new ArchCondition<>("have no @Nullable record component") {
      @Override
      public void check(final JavaClass item, final ConditionEvents events) {
        Arrays.stream(item.reflect().getRecordComponents())
            .map(component ->
                new SimpleConditionEvent(
                    item,
                    !component.getAnnotatedType().isAnnotationPresent(Nullable.class),
                    item.getName() + "." + component.getName() + " is @Nullable"))
            .forEach(events::add);
      }
    };
  }

  /**
   * {@code *Request} を {@code presentation.web.request} の record に、{@code *Response} を {@code
   * presentation.web.response} の record に限る規則を組み立てる。
   */
  /* package */ static ArchRule requestsAndResponsesArePresentationWebRecordsRule(
      final String basePackage) {
    return CompositeArchRule.of(
            presentationWebRecordsRule(basePackage, "Request", ".*.presentation.web.request"))
        .and(presentationWebRecordsRule(basePackage, "Response", ".*.presentation.web.response"))
        .because(
            "リクエストボディと応答は HTTP の利用者との契約であり、ユースケースの入力や参照の結果とは別に変わるため。"
                + "直し方：<UseCase>Request を <モジュール>.presentation.web.request の record に、"
                + "<QueryResult>Response を <モジュール>.presentation.web.response の record にする。"
                + conventions(
                    "docs/backend/class-roles/request.md",
                    "docs/backend/class-roles/response.md",
                    ADR_050,
                    ADR_145));
  }

  /** 名前が {@code suffix} で終わる型を、{@code pattern}（基底パッケージより後ろ）の record に限る規則を組み立てる。 */
  private static ArchRule presentationWebRecordsRule(
      final String basePackage, final String suffix, final String pattern) {
    return classes()
        .that()
        .resideInAPackage(basePackage + ".*..")
        .and()
        .haveSimpleNameEndingWith(suffix)
        .should()
        .beRecords()
        .andShould()
        .resideInAPackage(basePackage + pattern)
        .allowEmptyShould(true);
  }

  /**
   * {@code *Command} は record、{@code *Result} は record か、許可された型がすべて record の sealed interface
   * であることを求める。
   */
  private static ArchCondition<JavaClass> beRecordOrSealedInterfaceOfRecordsForResult() {
    return new ArchCondition<>(
        "be a record (a Result may be a sealed interface whose permitted types are all records)") {
      @Override
      public void check(final JavaClass item, final ConditionEvents events) {
        final boolean ok =
            item.isRecord()
                || (item.getSimpleName().endsWith(RESULT)
                    && item.isInterface()
                    && item.reflect().isSealed()
                    && Arrays.stream(item.reflect().getPermittedSubclasses())
                        .allMatch(Class::isRecord));
        events.add(
            new SimpleConditionEvent(
                item,
                ok,
                item.getName()
                    + (ok ? " is allowed" : " is not a record or a sealed interface of records")));
      }
    };
  }

  private static ArchCondition<JavaClass> notExtendOrBeExtended() {
    return new ArchCondition<>("not extend a non-Java class and not be extended or implemented") {
      @Override
      public void check(final JavaClass item, final ConditionEvents events) {
        item.getRawSuperclass()
            .filter(superclass -> !superclass.getPackageName().startsWith("java."))
            .ifPresent(superclass ->
                events.add(
                    SimpleConditionEvent.violated(
                        item,
                        item.getFullName() + " が " + superclass.getFullName() + " を継承している。")));
        for (final JavaClass subclass : item.getSubclasses()) {
          events.add(
              SimpleConditionEvent.violated(
                  item, subclass.getFullName() + " が " + item.getFullName() + " を継承または実装している。"));
        }
      }
    };
  }

  private static ArchCondition<JavaClass> exposeOnlyTransactionalHandle() {
    return new ArchCondition<>("expose only a @Transactional handle(*Command) returning *Result") {
      @Override
      public void check(final JavaClass item, final ConditionEvents events) {
        final List<JavaMethod> publicMethods = publicMethodsOf(item);
        final boolean valid =
            publicMethods.size() == 1 && isTransactionalHandle(publicMethods.getFirst());
        if (!valid) {
          events.add(
              SimpleConditionEvent.violated(
                  item, item.getFullName() + " の public メソッドが " + publicMethods + " である。"));
        }
      }
    };
  }

  private static boolean isTransactionalHandle(final JavaMethod method) {
    return "handle".equals(method.getName())
        && method.getRawParameterTypes().size() == 1
        && method.getRawParameterTypes().getFirst().getSimpleName().endsWith("Command")
        && method.getRawReturnType().getSimpleName().endsWith("Result")
        && method.isAnnotatedWith(Transactional.class);
  }

  private static ArchCondition<JavaClass> exposeOnlyOnAndCallOneCommandHandler() {
    return new ArchCondition<>("expose only on(event) and call exactly one *CommandHandler") {
      @Override
      public void check(final JavaClass item, final ConditionEvents events) {
        final List<JavaMethod> publicMethods = publicMethodsOf(item);
        final boolean exposesOnlyOn =
            publicMethods.size() == 1 && isModuleListenerOn(publicMethods.getFirst());
        final Set<String> handlers =
            item.getMethodCallsFromSelf().stream()
                .map(JavaMethodCall::getTargetOwner)
                .map(JavaClass::getFullName)
                .filter(name -> name.endsWith(COMMAND_HANDLER))
                .collect(Collectors.toSet());
        if (!exposesOnlyOn || handlers.size() != 1) {
          events.add(
              SimpleConditionEvent.violated(
                  item,
                  item.getFullName()
                      + " の public メソッドが "
                      + publicMethods
                      + "、呼び出す CommandHandler が "
                      + handlers
                      + " である。"));
        }
      }
    };
  }

  private static ArchCondition<JavaMethod> takeTenantScopedEvent(final String tenantScopedType) {
    return new ArchCondition<>("take only events that implement " + tenantScopedType) {
      @Override
      public void check(final JavaMethod item, final ConditionEvents events) {
        for (final JavaClass parameter : item.getRawParameterTypes()) {
          if (!parameter.isAssignableTo(tenantScopedType)) {
            events.add(
                SimpleConditionEvent.violated(
                    item,
                    item.getFullName()
                        + " の引数 "
                        + parameter.getName()
                        + " は、TenantScoped を実装しない。"));
          }
        }
      }
    };
  }

  private static boolean isModuleListenerOn(final JavaMethod method) {
    return "on".equals(method.getName())
        && method.getRawParameterTypes().size() == 1
        && "void".equals(method.getRawReturnType().getName())
        && method.isAnnotatedWith(ApplicationModuleListener.class);
  }

  private static ArchCondition<JavaClass> implementModuleQueriesWithReadOnlyTransactions() {
    return new ArchCondition<>(
        "reside in <module>.application, implement <module>.*Queries, and be read-only") {
      @Override
      public void check(final JavaClass item, final ConditionEvents events) {
        final String packageName = item.getPackageName();
        final String modulePackage =
            packageName.substring(0, Math.max(0, packageName.lastIndexOf('.')));
        final boolean implementsQueries =
            packageName.endsWith(".application")
                && item.getAllRawInterfaces().stream()
                    .anyMatch(queries ->
                        queries.getSimpleName().endsWith("Queries")
                            && queries.getPackageName().equals(modulePackage));
        final List<JavaMethod> writableMethods =
            publicMethodsOf(item).stream()
                .filter(method -> !isReadOnlyTransactional(method))
                .toList();
        if (!implementsQueries || !writableMethods.isEmpty()) {
          events.add(
              SimpleConditionEvent.violated(
                  item,
                  item.getFullName()
                      + " は "
                      + modulePackage
                      + " の *Queries を実装していないか、readOnly でない public メソッド "
                      + writableMethods
                      + " を持つ。"));
        }
      }
    };
  }

  private static boolean isReadOnlyTransactional(final JavaMethod method) {
    return method
        .tryGetAnnotationOfType(Transactional.class)
        .map(Transactional::readOnly)
        .orElse(false);
  }

  /** 呼び出しが、名前のリフレクションで列と項目を対応づける jOOQ のメソッドかを返す。 */
  private static boolean isJooqReflectionMapping(final JavaMethodCall call) {
    final JavaClass owner = call.getTargetOwner();
    if (!resideInAnyPackage("org.jooq..", BASE_PACKAGE + ".jooq..").test(owner)) {
      return false;
    }
    final String name = call.getName();
    final List<JavaClass> parameters = call.getTarget().getRawParameterTypes();
    final boolean takesClass =
        parameters.stream().anyMatch(parameter -> parameter.isEquivalentTo(Class.class));
    final boolean takesObject =
        parameters.stream().anyMatch(parameter -> parameter.isEquivalentTo(Object.class));
    return takesClass && (JOOQ_CLASS_MAPPING_METHODS.contains(name) || name.endsWith("Into"))
        || takesObject
            && JOOQ_OBJECT_MAPPING_METHODS.contains(name)
            && (owner.isAssignableTo(Record.class) || owner.isAssignableTo(DSLContext.class));
  }

  /** because の最後に置く、規約への参照を作る。 */
  private static String conventions(final String... paths) {
    return "規約：" + String.join("、", paths);
  }

  /** 合成メソッドとブリッジメソッドを除いた、クラス自身が宣言する public メソッドを返す。 */
  private static List<JavaMethod> publicMethodsOf(final JavaClass javaClass) {
    return javaClass.getMethods().stream()
        .filter(method -> method.getModifiers().contains(JavaModifier.PUBLIC))
        .filter(method -> !method.getModifiers().contains(JavaModifier.SYNTHETIC))
        .filter(method -> !method.getModifiers().contains(JavaModifier.BRIDGE))
        .toList();
  }
}

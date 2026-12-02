package com.example.demo.architecture;

import static com.example.demo.architecture.ViolatingFixtures.VIOLATING;
import static com.example.demo.architecture.ViolatingFixtures.row;

import com.example.demo.architecture.ViolatingFixtures.FixtureRow;
import java.util.stream.Stream;

/**
 * {@link ArchitectureRuleFixtureTest} が使う、{@link PackageByFeatureOnionArchitectureTest}、{@link
 * PackageRolesArchTest}、{@link ClassRoleArchTest} などの規則と、それを検出する違反フィクスチャの対応の行。
 */
final class ArchRuleFixtureRows {

  /** リフレクションで対応づける違反フィクスチャのクラス名。 */
  private static final String REFLECTIVE_READER =
      "ordering.infrastructure.persistence.ReflectiveOrderReader";

  /** 例外を Problem Details へ変える違反フィクスチャのクラス名。 */
  private static final String ERROR_ADVICE = "ordering.presentation.web.OrderErrorAdvice";

  /** 機能モジュールが応答の status と本文を決める違反フィクスチャのクラス名。 */
  private static final String RESPONSE_STATUSES = "ordering.presentation.web.OrderResponseStatuses";

  /** 状態の種類で分岐する違反フィクスチャのクラス名。 */
  private static final String DISPATCH_ORDER = "ordering.application.DispatchOrderCommandHandler";

  /** 違反フィクスチャの {@code OrderErrorAdvice} の、例外を変えるメソッド。 */
  private static final String ERROR_ADVICE_HANDLE =
      ERROR_ADVICE + ".handle(java.lang.IllegalStateException)>";

  /** クラスの役割と配置の規則が、対応する違反フィクスチャを検出することを確かめる行を作る。 */
  /* package */ static Stream<FixtureRow> rows() {
    return Stream.of(
        row(
            "dependenciesPointInward",
            PackageByFeatureOnionArchitectureTest.dependenciesPointInwardRule(VIOLATING),
            "ordering.infrastructure.messaging.OrderPlacedPublisher"),
        row(
            "infrastructureDependsOnlyOnDomainModel",
            PackageByFeatureOnionArchitectureTest.infrastructureDependsOnlyOnDomainModelRule(
                VIOLATING),
            "ordering.infrastructure.persistence.ExpiredOrderSweeper"),
        row(
            "databaseTechnologyApisAreOnlyUsedByPersistenceAdapters",
            PackageByFeatureOnionArchitectureTest
                .databaseTechnologyApisAreOnlyUsedByPersistenceAdaptersRule(VIOLATING),
            "ordering.application.JooqOrderCounter"),
        row(
            "sharedModuleIsUsedOnlyByPersistenceAdapters",
            PackageByFeatureOnionArchitectureTest.sharedModuleIsUsedOnlyByPersistenceAdaptersRule(
                VIOLATING),
            "ordering.application.OrderAuditColumns"),
        row(
            "sharedModuleIsUsedOnlyByPersistenceAdapters: eventresubmission",
            PackageByFeatureOnionArchitectureTest.sharedModuleIsUsedOnlyByPersistenceAdaptersRule(
                VIOLATING),
            "ordering.application.OrderResubmission"),
        row(
            "sharedModuleIsUsedOnlyByPersistenceAdapters: locking",
            PackageByFeatureOnionArchitectureTest.sharedModuleIsUsedOnlyByPersistenceAdaptersRule(
                VIOLATING),
            "ordering.application.OrderLocking"),
        row(
            "httpTypesAreNotUsedByInnerLayers: shared",
            PackageByFeatureOnionArchitectureTest.httpTypesAreNotUsedByInnerLayersRule(VIOLATING),
            "shared.persistence.ChildRowWriter"),
        row(
            "httpTypesAreNotUsedByInnerLayers: application",
            PackageByFeatureOnionArchitectureTest.httpTypesAreNotUsedByInnerLayersRule(VIOLATING),
            "ordering.application.HttpStatusCommandHandler"),
        row(
            "httpTypesAreNotUsedByInnerLayers: infrastructure.persistence",
            PackageByFeatureOnionArchitectureTest.httpTypesAreNotUsedByInnerLayersRule(VIOLATING),
            "ordering.infrastructure.persistence.HttpStatusOrderReader"),
        httpErrorRow(
            "RestControllerAdvice",
            ERROR_ADVICE
                + "> is annotated with <org.springframework.web.bind.annotation.RestControllerAdvice>"),
        httpErrorRow(
            "ControllerAdvice",
            "ordering.presentation.web.OrderStatusAdvice> is annotated with "
                + "<org.springframework.web.bind.annotation.ControllerAdvice>"),
        httpErrorRow(
            "ExceptionHandler",
            ERROR_ADVICE_HANDLE
                + " is annotated with <org.springframework.web.bind.annotation.ExceptionHandler>"),
        httpErrorRow(
            "ResponseStatus",
            ERROR_ADVICE_HANDLE
                + " is annotated with <org.springframework.web.bind.annotation.ResponseStatus>"),
        httpErrorRow(
            "ProblemDetail",
            ERROR_ADVICE_HANDLE + " has return type <org.springframework.http.ProblemDetail>"),
        httpErrorRow(
            "ErrorResponseException",
            "ordering.presentation.web.OrderRejectedException> extends class "
                + "<org.springframework.web.ErrorResponseException>"),
        httpErrorRow(
            "ResponseStatusException",
            "ordering.application.HttpStatusCommandHandler.handle()> calls constructor "
                + "<org.springframework.web.server.ResponseStatusException.<init>"),
        httpErrorRow(
            "ErrorResponse",
            RESPONSE_STATUSES
                + ".rejected(java.lang.Exception)> calls method "
                + "<org.springframework.web.ErrorResponse.builder("),
        httpErrorRow(
            "HttpStatus.UNPROCESSABLE_CONTENT",
            RESPONSE_STATUSES
                + ".unprocessable()> gets field "
                + "<org.springframework.http.HttpStatus.UNPROCESSABLE_CONTENT>"),
        httpErrorRow(
            "HttpStatus.CONFLICT",
            RESPONSE_STATUSES
                + ".conflict()> gets field <org.springframework.http.HttpStatus.CONFLICT>"),
        httpErrorRow(
            "ResponseStatus of a success",
            RESPONSE_STATUSES
                + ".created()> is annotated with "
                + "<org.springframework.web.bind.annotation.ResponseStatus>"),
        httpErrorRow(
            "ResponseStatus without value",
            RESPONSE_STATUSES
                + ".unspecified()> is annotated with "
                + "<org.springframework.web.bind.annotation.ResponseStatus>"),
        row(
            "failureReasonsAreModuleEnums: not an enum",
            PackageByFeatureOnionArchitectureTest.failureReasonsAreModuleEnumsRule(VIOLATING),
            "ordering.domain.model.OrderRejectionReason> is no enum"),
        row(
            "failureReasonsAreModuleEnums: outside a module",
            PackageByFeatureOnionArchitectureTest.failureReasonsAreModuleEnumsRule(VIOLATING),
            "RootFailure> does not reside in a package"),
        row(
            "noSuchElementExceptionIsNotThrown",
            GeneralCodingRulesArchTest.noSuchElementExceptionIsNotThrown,
            "ordering.application.LegacyOrderFinder.notFound("),
        row(
            "noSuchElementExceptionIsNotThrown: orElseThrow",
            GeneralCodingRulesArchTest.noSuchElementExceptionIsNotThrown,
            "ordering.application.LegacyOrderFinder.firstOrFail("),
        row(
            "featureCodeUsesOnlySlf4jFacade",
            GeneralCodingRulesArchTest.featureCodeUsesOnlySlf4jFacade,
            "ordering.application.LogbackOrderAuditor"),
        row(
            "autowiredMethodsAreNotUsed",
            GeneralCodingRulesArchTest.autowiredMethodsAreNotUsed,
            "ordering.application.SetterInjectedOrderMailer.setSender("),
        row(
            "legacyDateTimeTypesAreNotUsed",
            DateTimeConventionsArchTest.legacyDateTimeTypesAreNotUsed,
            "ordering.application.LegacyOrderTimestamp"),
        row(
            "moduleApiDoesNotExposeInternalTypes",
            PackageByFeatureOnionArchitectureTest.moduleApiDoesNotExposeInternalTypesRule(
                VIOLATING),
            "ordering.OrderPlacedWithModel"),
        row(
            "moduleApiDoesNotExposeInternalTypes: shared.tenancy の TenantContext",
            PackageByFeatureOnionArchitectureTest.moduleApiDoesNotExposeInternalTypesRule(
                VIOLATING),
            "ordering.OrderPlacedReadingTenantContext"),
        row(
            "domainModelDependsOnlyOnAllowedTypes: Spring のアノテーション",
            PackageByFeatureOnionArchitectureTest.domainModelDependsOnlyOnAllowedTypesRule(
                VIOLATING),
            "ordering.domain.model.OrderFactory"),
        row(
            "domainModelDependsOnlyOnAllowedTypes: 外部ライブラリの型を戻り値にした interface",
            PackageByFeatureOnionArchitectureTest.domainModelDependsOnlyOnAllowedTypesRule(
                VIOLATING),
            "ordering.domain.model.OrderRetryPolicy"),
        row(
            "domainModelDependsOnlyOnAllowedTypes: SLF4J の Logger",
            PackageByFeatureOnionArchitectureTest.domainModelDependsOnlyOnAllowedTypesRule(
                VIOLATING),
            "ordering.domain.model.LoggingOrder"),
        row(
            "domainModelDependsOnlyOnAllowedTypes: java.net.http の HttpClient",
            PackageByFeatureOnionArchitectureTest.domainModelDependsOnlyOnAllowedTypesRule(
                VIOLATING),
            "ordering.domain.model.RemoteOrderLookup"),
        row(
            "domainModelDependsOnlyOnAllowedTypes: shared.tenancy.TenantContext",
            PackageByFeatureOnionArchitectureTest.domainModelDependsOnlyOnAllowedTypesRule(
                VIOLATING),
            "ordering.domain.model.TenantReadingOrder"),
        row(
            "applicationDependsOnlyOnAllowedTypes",
            PackageByFeatureOnionArchitectureTest.applicationDependsOnlyOnAllowedTypesRule(
                VIOLATING),
            "ordering.application.OrderRetryRunner"),
        row(
            "valueObjectsDoNotThrowBusinessRuleViolation",
            PackageByFeatureOnionArchitectureTest.valueObjectsDoNotThrowBusinessRuleViolation,
            "ordering.domain.model.Discount"),
        row(
            "domainServicesDependOnlyOnDomainAndJava",
            PackageByFeatureOnionArchitectureTest.domainServicesDependOnlyOnDomainAndJavaRule(
                VIOLATING),
            "ordering.domain.service.DiscountPolicy"),
        row(
            "domainServicesAreAnnotatedWithService",
            PackageByFeatureOnionArchitectureTest.domainServicesAreAnnotatedWithService,
            "ordering.domain.service.ShippingFeeCalculator"),
        row(
            "servicesResideInApplicationOrDomainService",
            PackageByFeatureOnionArchitectureTest.servicesResideInApplicationOrDomainService,
            "ordering.infrastructure.client.PaymentService"),
        row(
            "controllersResideInPresentationWeb",
            PackageByFeatureOnionArchitectureTest.controllersResideInPresentationWeb,
            "ordering.presentation.OrderResource"),
        row(
            "controllersResideInPresentationWeb: presentation.web.request",
            PackageByFeatureOnionArchitectureTest.controllersResideInPresentationWeb,
            "ordering.presentation.web.request.OrderLineController> does not reside in any package"),
        row(
            "repositoriesResideInPersistenceAdapters",
            PackageByFeatureOnionArchitectureTest.repositoriesResideInPersistenceAdapters,
            "ordering.application.OrderArchiveStore"),
        row(
            "presentationDoesNotDependOnDomain",
            PackageByFeatureOnionArchitectureTest.presentationDoesNotDependOnDomain,
            "ordering.presentation.web.OrderDetailsResponse"),
        row(
            "domainInterfacesAreImplementedInInfrastructure",
            PackageByFeatureOnionArchitectureTest
                .domainInterfacesAreImplementedInInfrastructureRule(VIOLATING),
            "ordering.application.InMemoryOrderRepository"),
        row(
            "repositoryImplementationsAreJooqRepositories",
            PackageByFeatureOnionArchitectureTest.repositoryImplementationsAreJooqRepositories,
            "ordering.application.InMemoryOrderRepository"),
        row(
            "externalSystemImplementationsAreClients",
            PackageByFeatureOnionArchitectureTest.externalSystemImplementationsAreClients,
            "ordering.infrastructure.client.PaymentGatewayAdapter"),
        row(
            "transactionalIsNotDeclaredAtClassLevel",
            PackageByFeatureOnionArchitectureTest.transactionalIsNotDeclaredAtClassLevel,
            "ordering.application.ShipOrderCommandHandler"),
        row(
            "transactionalMethodsArePublicApplicationMethods",
            PackageByFeatureOnionArchitectureTest.transactionalMethodsArePublicApplicationMethods,
            "ordering.infrastructure.persistence.OrderAuditRecorder"),
        row(
            "moduleListenersAreApplicationListeners",
            ClassRoleArchTest.moduleListenersAreApplicationListeners,
            "ordering.infrastructure.persistence.OrderAuditRecorder"),
        row(
            "moduleRootTypesAreRecordsEnumsOrQueries",
            ClassRoleArchTest.moduleRootTypesAreRecordsEnumsOrQueriesRule(VIOLATING),
            "ordering.OrderOperations"),
        row(
            "applicationServicesHaveRoleNames",
            ClassRoleArchTest.applicationServicesHaveRoleNames,
            "ordering.application.PlaceOrderService"),
        row(
            "commandHandlersExposeOnlyTransactionalHandle",
            ClassRoleArchTest.commandHandlersExposeOnlyTransactionalHandle,
            "ordering.application.CancelOrderCommandHandler"),
        row(
            "commandsAndResultsAreApplicationRecords",
            ClassRoleArchTest.commandsAndResultsAreApplicationRecordsRule(VIOLATING),
            "ordering.application.ConfirmOrderCommand"),
        row(
            "commandsAndResultsAreApplicationRecords: sealed でない interface の Result",
            ClassRoleArchTest.commandsAndResultsAreApplicationRecordsRule(VIOLATING),
            "ordering.application.RefundOrderResult"),
        row(
            "commandsAndResultsAreApplicationRecords: 許可された型に class を持つ Result",
            ClassRoleArchTest.commandsAndResultsAreApplicationRecordsRule(VIOLATING),
            "ordering.application.VoidOrderResult"),
        row(
            "commandsAndResultsAreApplicationRecords: shared.concurrency",
            ClassRoleArchTest.commandsAndResultsAreApplicationRecordsRule(VIOLATING),
            "shared.concurrency.ForceUnlockCommand"),
        row(
            "resultComponentsAreNotNullable",
            ClassRoleArchTest.resultComponentsAreNotNullableRule(VIOLATING),
            "ordering.application.HoldOrderResult"),
        row(
            "commandHandlersDoNotDependOnOtherCommandHandlers",
            ClassRoleArchTest.commandHandlersDoNotDependOnOtherCommandHandlers,
            "ordering.application.ConfirmOrderCommandHandler"),
        row(
            "externalSystemCommandHandlersAreDependedOnlyByListeners: Controller",
            ClassRoleArchTest.externalSystemCommandHandlersAreDependedOnlyByListeners,
            "ordering.presentation.web.ChargeOrderController"),
        row(
            "externalSystemCommandHandlersAreDependedOnlyByListeners: application の外の Listener",
            ClassRoleArchTest.externalSystemCommandHandlersAreDependedOnlyByListeners,
            "ordering.presentation.web.ChargeOrderListener"),
        row(
            "externalSystemInterfacesAreUsedOnlyByCommandHandlersAndClients: Domain Service",
            ClassRoleArchTest.externalSystemInterfacesAreUsedOnlyByCommandHandlersAndClients,
            "ordering.domain.service.PaymentChargePolicy"),
        row(
            "externalSystemInterfacesAreUsedOnlyByCommandHandlersAndClients: domain.model",
            ClassRoleArchTest.externalSystemInterfacesAreUsedOnlyByCommandHandlersAndClients,
            "ordering.domain.model.PaymentCharger"),
        row(
            "externalSystemInterfacesAreUsedOnlyByCommandHandlersAndClients: Client ではない設定クラス",
            ClassRoleArchTest.externalSystemInterfacesAreUsedOnlyByCommandHandlersAndClients,
            "ordering.infrastructure.client.PaymentChargerConfig"),
        row(
            "externalSystemInterfacesAreUsedOnlyByCommandHandlersAndClients: 補助のクラス",
            ClassRoleArchTest.externalSystemInterfacesAreUsedOnlyByCommandHandlersAndClients,
            "ordering.application.OrderPaymentCharger"),
        row(
            "eventPublisherIsUsedOnlyByCommandHandlers: Controller",
            ClassRoleArchTest.eventPublisherIsUsedOnlyByCommandHandlers,
            "ordering.presentation.web.OrderEventController"),
        row(
            "eventPublisherIsUsedOnlyByCommandHandlers: ApplicationEventMulticaster",
            ClassRoleArchTest.eventPublisherIsUsedOnlyByCommandHandlers,
            "ordering.presentation.web.OrderEventMulticasterController"),
        row(
            "eventPublisherIsUsedOnlyByCommandHandlers: ApplicationContext",
            ClassRoleArchTest.eventPublisherIsUsedOnlyByCommandHandlers,
            "ordering.application.OrderContextPublisher"),
        row(
            "eventPublisherIsUsedOnlyByCommandHandlers: shared",
            ClassRoleArchTest.eventPublisherIsUsedOnlyByCommandHandlers,
            "shared.events.OrderEventForwarder"),
        row(
            "commandHandlersAndListenersDoNotUseInheritance: 役割名でないサブクラス",
            ClassRoleArchTest.commandHandlersAndListenersDoNotUseInheritance,
            "ordering.application.ReopenOrderHandler"),
        row(
            "commandHandlersAndListenersDoNotUseInheritance: 基底クラス",
            ClassRoleArchTest.commandHandlersAndListenersDoNotUseInheritance,
            "ordering.application.OrderHandlerSupport"),
        row(
            "commandHandlersAndListenersDoNotUseInheritance: インタフェースの実装",
            ClassRoleArchTest.commandHandlersAndListenersDoNotUseInheritance,
            "ordering.application.OrderShippedReceiver"),
        row(
            "commandHandlersAndListenersDoNotImplementInterfaces: CommandHandler",
            ClassRoleArchTest.commandHandlersAndListenersDoNotImplementInterfaces,
            "ordering.application.ShelveOrderCommandHandler"),
        row(
            "commandHandlersAndListenersDoNotImplementInterfaces: Listener",
            ClassRoleArchTest.commandHandlersAndListenersDoNotImplementInterfaces,
            "ordering.application.ChargeTriggerListener"),
        row(
            "listenersAreNotCalled",
            ClassRoleArchTest.listenersAreNotCalled,
            "ordering.presentation.web.OrderPaidController"),
        row(
            "moduleListenerEventsAreTenantScoped",
            ClassRoleArchTest.moduleListenerEventsAreTenantScopedRule(VIOLATING),
            "inventory.application.OrderPlacedWithoutTenantListener.on("),
        row(
            "tenantIsBoundOnlyByAllowedCallers",
            ClassRoleArchTest.tenantIsBoundOnlyByAllowedCallersRule(VIOLATING),
            "ordering.application.TenantSwitchingCommandHandler"),
        row(
            "tenantIsBoundOnlyByAllowedCallers: 別のモジュールの filter のメソッド参照",
            ClassRoleArchTest.tenantIsBoundOnlyByAllowedCallersRule(VIOLATING),
            "ordering.presentation.web.HeaderTenantFilter"),
        row(
            "unboundTenantIsReadOnlyByTransactionManager",
            ClassRoleArchTest.unboundTenantIsReadOnlyByTransactionManagerRule(VIOLATING),
            "ordering.application.TenantDefaultingCommandHandler"),
        row(
            "roleAndTenantAreSetOnlyByTransactionManager",
            ClassRoleArchTest.roleAndTenantAreSetOnlyByTransactionManagerRule(VIOLATING),
            "ordering.infrastructure.persistence.TenantSwitchingOrderAccess"),
        row(
            "eventListenersAreApplicationModuleListeners: @EventListener",
            ClassRoleArchTest.eventListenersAreApplicationModuleListeners,
            "inventory.application.StockEventReceiver.onPlaced("),
        row(
            "eventListenersAreApplicationModuleListeners: @TransactionalEventListener",
            ClassRoleArchTest.eventListenersAreApplicationModuleListeners,
            "inventory.application.StockEventReceiver.afterPlaced("),
        row(
            "applicationListenerIsNotImplemented",
            ClassRoleArchTest.applicationListenerIsNotImplemented,
            "inventory.application.StockLevelWatcher"),
        row(
            "listenersExposeOnlyOnAndCallOneCommandHandler",
            ClassRoleArchTest.listenersExposeOnlyOnAndCallOneCommandHandler,
            "inventory.application.OrderPlacedListener"),
        row(
            "requestsAndResponsesArePresentationWebRecords",
            ClassRoleArchTest.requestsAndResponsesArePresentationWebRecordsRule(VIOLATING),
            "ordering.presentation.web.PlaceOrderRequest> is no record"),
        row(
            "requestsAndResponsesArePresentationWebRecords: presentation.web.request の外の Request",
            ClassRoleArchTest.requestsAndResponsesArePresentationWebRecordsRule(VIOLATING),
            "ordering.presentation.web.PlaceOrderRequest> does not reside in a package"),
        row(
            "requestsAndResponsesArePresentationWebRecords: presentation.security の Request",
            ClassRoleArchTest.requestsAndResponsesArePresentationWebRecordsRule(VIOLATING),
            "ordering.presentation.security.SignInRequest> does not reside in a package"),
        row(
            "requestsAndResponsesArePresentationWebRecords: presentation.web.response の外の Response",
            ClassRoleArchTest.requestsAndResponsesArePresentationWebRecordsRule(VIOLATING),
            "ordering.presentation.web.OrderSummaryResponse> does not reside in a package"),
        row(
            "classesResideInKnownPackages: ベースパッケージ",
            PackageRolesArchTest.classesResideInKnownPackagesRule(VIOLATING),
            "RootFailure> is not annotated with @SpringBootApplication"),
        row(
            "classesResideInKnownPackages: モジュールの一覧のパッケージの下",
            PackageRolesArchTest.classesResideInKnownPackagesRule(VIOLATING),
            "ordering.application.support.OrderLineFormatter> does not reside in any package"),
        row(
            "classesResideInKnownPackages: platform のルート",
            PackageRolesArchTest.classesResideInKnownPackagesRule(VIOLATING),
            "platform.PlatformDefaults> does not reside in any package"),
        roleRow(".*.presentation.web", "ordering.presentation.web.OrderSummaryResponse"),
        roleRow(".*.presentation.web", "ordering.presentation.web.OrderPaths"),
        roleRow(
            ".*.presentation.web.request", "ordering.presentation.web.request.OrderLineController"),
        roleRow(".*.presentation.web.response", "ordering.presentation.web.response.OrderLineView"),
        roleRow(".*.presentation.security", "ordering.presentation.security.OrderSessionHelper"),
        roleRow(".*.application", "ordering.application.OrderCleanupJob"),
        roleRow(".*.domain.model", "ordering.domain.model.ShippingConfig"),
        roleRow(".*.domain.model", "ordering.domain.model.JooqOrderRow"),
        roleRow(".*.domain.model", "ordering.domain.model.OrderMapper"),
        roleRow(
            ".*.infrastructure.persistence", "ordering.infrastructure.persistence.OrderRowMapper"),
        roleRow(".*.infrastructure.client", "ordering.infrastructure.client.PaymentRetrySettings"),
        roleRow(".platform.security", "platform.security.SessionCookies"),
        roleRow(".platform.web", "platform.web.CookieSupport"),
        roleRow(".platform.observability", "platform.observability.TraceAttributes"),
        row(
            "modulePackagesAreFreeOfCycles",
            PackageRolesArchTest.modulePackagesAreFreeOfCyclesRule(VIOLATING),
            "ordering.presentation.security.OrderSessionHelper"),
        row(
            "queryServicesImplementModuleQueries",
            ClassRoleArchTest.queryServicesImplementModuleQueries,
            "ordering.application.OrderQueryService"),
        row(
            "queryResultStatusIsNotReadByOtherModules: status()",
            ClassRoleArchTest.queryResultStatusIsNotReadByOtherModulesRule(VIOLATING),
            "inventory.application.OrderStatusGuard.isConfirmed("),
        row(
            "queryResultStatusIsNotReadByOtherModules: *Status method reference",
            ClassRoleArchTest.queryResultStatusIsNotReadByOtherModulesRule(VIOLATING),
            "inventory.application.OrderStatusGuard.paidStatuses("),
        row(
            "domainModelHasNoStateEnums",
            AggregateStateArchTest.domainModelHasNoStateEnumsRule(VIOLATING),
            "ordering.domain.model.DeliveryStatus>"),
        row(
            "domainModelHasNoStateEnums: 入れ子の State",
            AggregateStateArchTest.domainModelHasNoStateEnumsRule(VIOLATING),
            "ordering.domain.model.DeliveryStatus$LabelState>"),
        row(
            "stateKindIsCalledOnlyByRepositoriesAndQueryServices",
            AggregateStateArchTest.stateKindIsCalledOnlyByRepositoriesAndQueryServicesRule(
                VIOLATING),
            DISPATCH_ORDER + ".isShipped("),
        row(
            "stateKindIsCalledOnlyByRepositoriesAndQueryServices: record",
            AggregateStateArchTest.stateKindIsCalledOnlyByRepositoriesAndQueryServicesRule(
                VIOLATING),
            DISPATCH_ORDER + ".isPending("),
        row(
            "stateKindIsCalledOnlyByRepositoriesAndQueryServices: method reference",
            AggregateStateArchTest.stateKindIsCalledOnlyByRepositoriesAndQueryServicesRule(
                VIOLATING),
            DISPATCH_ORDER + ".kinds("),
        row(
            "stateRecordsDeclareNoMethods",
            AggregateStateArchTest.stateRecordsDeclareNoMethodsRule(VIOLATING),
            "ordering.domain.model.ParcelState$InTransit.isTracked()"),
        row(
            "aggregateRestoreIsCalledOnlyByRepositories",
            AggregateStateArchTest.aggregateRestoreIsCalledOnlyByRepositoriesRule(VIOLATING),
            "ordering.application.ImportOrderCommandHandler.reset("),
        row(
            "aggregateRestoreIsCalledOnlyByRepositories: method reference",
            AggregateStateArchTest.aggregateRestoreIsCalledOnlyByRepositoriesRule(VIOLATING),
            "ordering.application.ImportOrderCommandHandler.restorer("),
        row(
            "mappingLibrariesAreNotUsed",
            ClassRoleArchTest.mappingLibrariesAreNotUsed,
            REFLECTIVE_READER + ".defaultRecordMapper("),
        row(
            "mappingLibrariesAreNotUsed: DefaultRecordUnmapper",
            ClassRoleArchTest.mappingLibrariesAreNotUsed,
            REFLECTIVE_READER + ".defaultRecordUnmapper("),
        reflectionRow("recordInto"),
        reflectionRow("resultInto"),
        reflectionRow("fetchInto"),
        reflectionRow("fetchOneInto"),
        reflectionRow("fetchOptionalInto"),
        reflectionRow("fetchSingleInto"),
        reflectionRow("intoMap"),
        reflectionRow("intoGroups"),
        reflectionRow("fetchMap"),
        reflectionRow("fetchGroups"),
        reflectionRow("recordIntoObject"),
        reflectionRow("recordFrom"),
        reflectionRow("newRecordFromObject"));
  }

  /** {@code jooqReflectionMappingIsNotUsed} が、違反フィクスチャの同名のメソッドの呼び出しを検出することを確かめる行を作る。 */
  private static FixtureRow reflectionRow(final String method) {
    return row(
        "jooqReflectionMappingIsNotUsed: " + method,
        ClassRoleArchTest.jooqReflectionMappingIsNotUsed,
        REFLECTIVE_READER + "." + method + "(");
  }

  /**
   * {@code packagesHoldOnlyTheirRoles} が、表の {@code
   * pattern}（基底パッケージより後ろ）の行で違反フィクスチャの型を検出することを確かめる行を作る。
   */
  private static FixtureRow roleRow(final String pattern, final String violatingClass) {
    return row(
        "packagesHoldOnlyTheirRoles: "
            + pattern
            + " の "
            + violatingClass.substring(violatingClass.lastIndexOf('.') + 1),
        PackageRolesArchTest.packagesHoldOnlyTheirRolesRule(VIOLATING),
        violatingClass + "> は " + VIOLATING + pattern + " に置く名前");
  }

  /** {@code httpErrorsAreMappedOnlyInPlatformError} が、型か注釈への依存を 1 つ検出することを確かめる行を作る。 */
  private static FixtureRow httpErrorRow(final String type, final String violation) {
    return row(
        "httpErrorsAreMappedOnlyInPlatformError: " + type,
        PackageByFeatureOnionArchitectureTest.httpErrorsAreMappedOnlyInPlatformErrorRule(VIOLATING),
        violation);
  }

  private ArchRuleFixtureRows() {}
}

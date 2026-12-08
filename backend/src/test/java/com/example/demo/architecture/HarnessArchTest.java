package com.example.demo.architecture;

import com.example.demo.harness.HarnessModule;
import com.tngtech.archunit.lang.ArchRule;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * 本番のクラスに対象がない ArchUnit の規則を、テスト専用の harness のモジュールのクラス（{@link
 * HarnessModule#moduleClasses()}）でも検査する（ADR-151）。
 *
 * <p>本番のクラスにリスナーと {@code @Async} のメソッドがない間、これらの規則は本番のクラスを何も検査せずに通る。harness の検査は空を許さず、harness
 * から対象のクラスやメソッドが無くなれば失敗する。
 */
class HarnessArchTest {

  @ParameterizedTest(name = "{0}")
  @MethodSource("rulesWithoutProductionTargets")
  @DisplayName("本番のクラスに対象がない規則は、harness のモジュールのクラスに対象があり、その対象が規則を守る")
  void harnessModuleFollowsRule(final String name, final ArchRule rule) {
    rule.allowEmptyShould(false).check(HarnessModule.moduleClasses());
  }

  private static Stream<Arguments> rulesWithoutProductionTargets() {
    return Stream.of(
        Arguments.of(
            "listenersExposeOnlyOnAndCallOneCommandHandler",
            ClassRoleArchTest.listenersExposeOnlyOnAndCallOneCommandHandler),
        Arguments.of(
            "moduleListenerEventsAreTenantScoped",
            ClassRoleArchTest.moduleListenerEventsAreTenantScoped),
        Arguments.of(
            "moduleListenersAreApplicationListeners",
            ClassRoleArchTest.moduleListenersAreApplicationListeners),
        Arguments.of(
            "asyncMethodsReturnVoidOrFuture", ProxyRulesArchTest.asyncMethodsReturnVoidOrFuture));
  }
}

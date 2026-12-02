package com.example.demo;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.shared.eventresubmission.EventPublicationResubmitOnce;
import com.example.demo.testkit.SharedTestConfiguration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.security.web.SecurityFilterChain;

/**
 * 手での 1 回の再投入が使う Web のない文脈（{@code spring.main.web-application-type=none}）で、アプリケーション全体が起動することを確かめる。
 *
 * <p>対象の設定を渡すと Runner が JVM を終えるため、テストでは対象を渡さず、Web のない文脈だけを作る。 本番の {@code ResubmitOnceEnvironment}
 * が足す、定期の実行の停止などの設定は入れない。
 */
@SpringBootTest(webEnvironment = WebEnvironment.NONE)
@Import(SharedTestConfiguration.class)
class ResubmitOnceStartupTest {

  /** 起動した文脈。 */
  @Autowired private ApplicationContext context;

  @Test
  @DisplayName("Web のない文脈で、SecurityFilterChain なしに起動し、手での再投入の入口が使える")
  void startsWithoutWebApplication() {
    assertThat(context.getBeanNamesForType(SecurityFilterChain.class))
        .as("Web のない文脈では SecurityConfig を登録しない")
        .isEmpty();
    assertThat(context.getBeanNamesForType(EventPublicationResubmitOnce.class))
        .as("手での 1 回の再投入の入口")
        .hasSize(1);
  }
}

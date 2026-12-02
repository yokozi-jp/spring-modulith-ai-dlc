package com.example.demo;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.demo.testkit.SharedTestConfiguration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.web.context.WebApplicationContext;

/**
 * 手での 1 回の再投入の起動と同じ Web のない文脈（{@code spring.main.web-application-type=none}）で、アプリケーション全体の bean
 * が組み上がることを確かめる。
 *
 * <p>対象の設定を渡すと {@code ResubmitOnceEnvironment} がこの設定を足す。Runner は JVM を終えるため、テストでは対象を渡さず、設定だけを足す。
 */
@SpringBootTest(
    webEnvironment = WebEnvironment.NONE,
    properties = "spring.main.web-application-type=none")
@Import(SharedTestConfiguration.class)
class ResubmitOnceStartupTest {

  /** 起動した文脈。 */
  @Autowired private ApplicationContext context;

  @Test
  @DisplayName("Web のない文脈で、アプリケーション全体の bean が組み上がる")
  void contextStartsWithoutWebApplication() {
    assertThat(context).isNotInstanceOf(WebApplicationContext.class);
  }
}

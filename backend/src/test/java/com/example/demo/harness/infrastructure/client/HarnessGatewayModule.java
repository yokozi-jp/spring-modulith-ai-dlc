package com.example.demo.harness.infrastructure.client;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Import;

/**
 * harness の外部システムの Client を、テストの文脈に載せる構成。{@code harness-gateway.base-url} を設定したテストが {@code @Import}
 * する。
 *
 * <p>{@code HarnessModule} の走査から外す。走査に入れると、接続先のないテストの文脈が起動しなくなるためである。
 */
@TestConfiguration(proxyBeanMethods = false)
@Import(HarnessGatewayClient.class)
public class HarnessGatewayModule {}

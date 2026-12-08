package com.example.demo.harness;

import com.example.demo.harness.infrastructure.client.HarnessGatewayClient;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Import;

/**
 * harness の外部システムの Client を、テストの文脈に載せる構成。{@code harness-gateway.base-url} を設定したテストが {@code @Import}
 * する。
 *
 * <p>{@link HarnessModule} の入れ子にしない。入れ子の構成は、外側の構成を読むと一緒に読まれ、接続先のないテストの文脈が起動しなくなるためである。
 */
@TestConfiguration(proxyBeanMethods = false)
@Import(HarnessGatewayClient.class)
public class HarnessGatewayModule {}

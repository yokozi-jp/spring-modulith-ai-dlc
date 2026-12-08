package com.example.demo.harness.domain.model;

import java.util.UUID;

/** harness の外部システム。Client は HTTP で呼ぶ。 */
public interface HarnessGateway {

  /**
   * 冪等性キーを付けて値を送る。
   *
   * @param key 冪等性キー
   * @param amount 送る値
   */
  void send(UUID key, int amount);
}

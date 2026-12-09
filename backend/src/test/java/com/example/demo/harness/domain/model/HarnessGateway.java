package com.example.demo.harness.domain.model;

import java.util.UUID;

/** harness の外部システム。Client は HTTP で呼ぶ。 */
public interface HarnessGateway {

  /**
   * 冪等性キーを付けて値を送る。同じキーの要求は、外部システムが二重に処理しない。
   *
   * @param key 冪等性キー
   * @param amount 送る値
   * @return 業務の状態に記録する結果。一時障害と資格情報の不備は結果にせず、例外を投げる
   */
  SendOutcome send(UUID key, int amount);
}

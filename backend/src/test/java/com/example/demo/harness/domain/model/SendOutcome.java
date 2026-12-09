package com.example.demo.harness.domain.model;

/**
 * harness の外部システムに値を送った、業務の状態に記録する結果。
 *
 * <p>一時障害と資格情報の不備は結果にせず、外部システムの実装が例外を投げる（ADR-072）。
 */
public sealed interface SendOutcome {

  /**
   * 外部システムが受け付けた値。
   *
   * @param receiptId 外部システムが採番した受付の識別子
   */
  record Accepted(ReceiptId receiptId) implements SendOutcome {}

  /** 外部システムが業務の理由で拒否した値。 */
  record Rejected() implements SendOutcome {}

  /** 契約の不備（401、403、429 以外の 4xx、または契約に合わない応答）で送れなかった値。同じ要求を送り直しても回復しない。 */
  record Invalid() implements SendOutcome {}
}

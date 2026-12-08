package com.example.demo.harness.domain.model;

/**
 * harness の外部システムが採番した受付の識別子。
 *
 * @param value 空白だけでない識別子
 */
public record ReceiptId(String value) {

  /** 識別子が空白だけでないことを確かめる。 */
  public ReceiptId {
    if (value.isBlank()) {
      throw new IllegalArgumentException("receiptId must not be blank");
    }
  }
}

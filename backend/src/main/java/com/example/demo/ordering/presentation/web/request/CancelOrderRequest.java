package com.example.demo.ordering.presentation.web.request;

import com.example.demo.ordering.application.CancelOrderCommand;
import com.example.demo.shared.concurrency.ExpectedLockNo;
import com.example.demo.shared.idempotency.IdempotencyKey;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

/**
 * 下書きの注文を取り消す API の本文。
 *
 * @param lockNo 画面が読んだ注文のロック番号
 */
public record CancelOrderRequest(@NotNull @Min(1) @Schema(example = "1") long lockNo) {

  /** パス変数の注文 ID とヘッダーの冪等性キーと合わせて Command へ変換する。 */
  public CancelOrderCommand toCommand(final UUID orderId, final IdempotencyKey idempotencyKey) {
    return new CancelOrderCommand(orderId.toString(), new ExpectedLockNo(lockNo), idempotencyKey);
  }
}

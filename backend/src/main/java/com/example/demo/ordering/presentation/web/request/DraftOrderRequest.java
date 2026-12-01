package com.example.demo.ordering.presentation.web.request;

import com.example.demo.ordering.application.DraftOrderCommand;
import com.example.demo.shared.idempotency.IdempotencyKey;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * 下書きの注文を作る API の本文。
 *
 * @param customerOrderCode 客先注文番号。注文ごとに一意にする
 * @param lines 注文の明細
 */
public record DraftOrderRequest(
    @NotBlank @Size(min = 1, max = 30) @Schema(example = "C-2026-0001") String customerOrderCode,
    @NotEmpty @Size(min = 1, max = 100) List<@Valid OrderLineRequest> lines) {

  /** 明細を変更できないリストとして持つ。 */
  public DraftOrderRequest {
    lines = List.copyOf(lines);
  }

  /** ヘッダーの冪等性キーと合わせて Command へ変換する。 */
  public DraftOrderCommand toCommand(final IdempotencyKey idempotencyKey) {
    return new DraftOrderCommand(
        customerOrderCode,
        lines.stream()
            .map(line -> new DraftOrderCommand.Line(line.productId().toString(), line.quantity()))
            .toList(),
        idempotencyKey);
  }
}

package errorfixture.presentation.web;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.Map;

/**
 * エラー応答の検証用の要求。
 *
 * @param name 必須の名前
 * @param items 明細
 * @param labels key に {@code .} を含みうる付箋
 */
record ErrorFixtureRequest(
    @NotBlank(message = "{validation.required}") String name,
    @Valid List<ErrorFixtureItem> items,
    Map<String, @NotBlank String> labels) {}

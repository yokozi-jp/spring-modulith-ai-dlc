package com.example.demo.tenancy.presentation.web.response;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * ログインした利用者を返す API の本文。名前とメールアドレスは IdP の claim で、表示だけに使う。
 *
 * @param userId アプリの利用者の ID
 * @param name 表示する名前。空白でない name の claim、なければ空白でない preferred_username の claim で、どちらもなければ省く
 * @param email メールアドレス。email の claim で、なければ省く。確認済みとは限らない。宛先や照合に使わない
 */
public record CurrentUserResponse(
    @NotNull @Schema(example = "0b6f2c1e-4d3a-4e5f-8a7b-9c0d1e2f3a4b") UUID userId,
    @Schema(example = "山田 太郎") @Nullable String name,
    @Schema(example = "taro.yamada@example.com") @Nullable String email) {}

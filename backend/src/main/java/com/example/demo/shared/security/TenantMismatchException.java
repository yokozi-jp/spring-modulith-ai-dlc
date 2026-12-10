package com.example.demo.shared.security;

import java.io.Serial;
import org.springframework.security.access.AccessDeniedException;

/**
 * 要求が {@link #HEADER} で申告した、画面が見ているテナントが、セッションで選んでいるテナントと違うことを表す（ADR-153）。
 *
 * <p>header がない更新系の要求と、値が 1 行の UUID でない要求も、これで拒否する。{@code platform.error} の {@code
 * ApiExceptionHandler} が、権限不足の 403 と区別できる専用の type の 403 にする。
 */
public final class TenantMismatchException extends AccessDeniedException {

  /** 画面が見ているテナントの {@code public_id} を申告する header の名前。 */
  public static final String HEADER = "X-Expected-Tenant-Id";

  @Serial private static final long serialVersionUID = 1L;

  /** 失敗の説明を受け取る。説明は応答に入れない。 */
  public TenantMismatchException(final String message) {
    super(message);
  }
}

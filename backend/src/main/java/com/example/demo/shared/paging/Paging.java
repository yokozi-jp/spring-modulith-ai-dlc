package com.example.demo.shared.paging;

/**
 * テーブル画面の一覧で読むページ（ADR-155）。
 *
 * <p>値の範囲は Controller の Bean Validation が {@link #MAX_LIMIT} などで検査し、この record は検査しない（{@code
 * docs/backend/class-roles/search-criteria.md}）。
 *
 * @param page 読むページの番号。1 から数える
 * @param limit 1 ページの件数
 */
public record Paging(int page, int limit) {

  /** {@code page} の既定値。{@code @RequestParam} の {@code defaultValue} に書くので文字列で持つ。 */
  public static final String DEFAULT_PAGE = "1";

  /** {@code limit} の既定値（ADR-013）。{@code @RequestParam} の {@code defaultValue} に書くので文字列で持つ。 */
  public static final String DEFAULT_LIMIT = "20";

  /** {@code limit} の上限（ADR-013）。 */
  public static final int MAX_LIMIT = 100;

  /** 読み飛ばす行の数。{@code int} で掛けると大きな {@code page} であふれるので、{@code long} で計算する。 */
  public long offset() {
    return (long) (page - 1) * limit;
  }
}

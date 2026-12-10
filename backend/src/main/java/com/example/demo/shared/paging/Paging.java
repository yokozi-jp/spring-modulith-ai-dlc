package com.example.demo.shared.paging;

import java.util.List;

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

  /** 全件が収まる最後のページの番号。空の一覧も 1 とする。 */
  public long lastPage(final long totalItems) {
    return Math.max(1, (totalItems + limit - 1) / limit);
  }

  /**
   * 読み込んだ全件から、このページの行を切り出す。最後のページより後ろは、空のリストにする。
   *
   * @param all 並び順の決まった全件
   * @param <T> 行の型
   * @return このページの行。{@code all} の部分のビューである
   */
  public <T> List<T> slice(final List<T> all) {
    final int from = (int) Math.min(offset(), all.size());
    return all.subList(from, (int) Math.min((long) from + limit, all.size()));
  }
}

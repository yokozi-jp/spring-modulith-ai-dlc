package com.example.demo.shared.paging;

import java.util.List;
import java.util.function.Function;

/**
 * テーブル画面の一覧の 1 ページ（ADR-155）。
 *
 * <p>SQL でページを読む一覧は、読んだ行と件数から {@code new Page<>(items, totalItems)} を作る。 読み込んだ全件から切り出すときは {@link
 * #slice} を使う。
 *
 * @param items そのページの行
 * @param totalItems 検索条件に合う全件の数
 * @param <T> 行の型
 */
public record Page<T>(List<T> items, long totalItems) {

  /** 行を変更できないリストとして持つ。 */
  public Page {
    items = List.copyOf(items);
  }

  /**
   * 読み込んだ全件から、{@code paging} のページを切り出す。最後のページより後ろは、空の {@code items} と同じ {@code totalItems} にする。
   *
   * @param all 並び順の決まった全件
   * @param paging 読むページ
   * @param <T> 行の型
   * @return 切り出したページ
   */
  public static <T> Page<T> slice(final List<T> all, final Paging paging) {
    final int size = all.size();
    final int from = (int) Math.min(paging.offset(), size);
    final int to = (int) Math.min((long) from + paging.limit(), size);
    return new Page<>(all.subList(from, to), size);
  }

  /**
   * 行を {@code mapper} で写したページを返す。{@code totalItems} は変えない。
   *
   * @param mapper 行を写す関数
   * @param <R> 写した後の行の型
   * @return 写したページ
   */
  public <R> Page<R> map(final Function<? super T, ? extends R> mapper) {
    return new Page<>(items.stream().<R>map(mapper).toList(), totalItems);
  }
}

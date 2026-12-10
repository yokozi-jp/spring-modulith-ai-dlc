/**
 * テーブル画面の一覧のページングの語彙を置く（ADR-155）。読むページの {@link com.example.demo.shared.paging.Paging}
 * と、そのページの行と全件の数の {@link com.example.demo.shared.paging.Page} である。
 *
 * <p>Domain 以外のどの層からも使ってよい。今は Controller が定数を、QueryService が {@code Paging} と {@code Page}
 * を使う。モジュールルートの型（参照のインタフェース、参照の結果、検索条件）は標準型だけを持つので、ページを {@code int} の {@code page} と {@code
 * limit}、{@code long} の {@code totalItems} で受け渡す。業務の概念を置かず、Spring、HTTP、jOOQ に依存しない。
 */
@NamedInterface("paging")
@NullMarked
package com.example.demo.shared.paging;

import org.jspecify.annotations.NullMarked;
import org.springframework.modulith.NamedInterface;

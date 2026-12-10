/**
 * テーブル画面の一覧のページングの語彙として、読むページの {@link com.example.demo.shared.paging.Paging} を置く（ADR-155）。
 *
 * <p>Domain 以外のどの層からも使ってよい。モジュールルートの型（参照のインタフェース、参照の結果、検索条件）は標準型だけを持つので、ページを {@code int} の {@code
 * page} と {@code limit}、{@code long} の {@code totalItems} で受け渡す。業務の概念を置かず、Spring、jOOQ に依存しない。{@link
 * com.example.demo.shared.paging.PageLinks} は、HTTP の {@code Link} ヘッダーの値を文字列で作るので、Presentation
 * 層から使う（ADR-157）。
 */
@NamedInterface("paging")
@NullMarked
package com.example.demo.shared.paging;

import org.jspecify.annotations.NullMarked;
import org.springframework.modulith.NamedInterface;

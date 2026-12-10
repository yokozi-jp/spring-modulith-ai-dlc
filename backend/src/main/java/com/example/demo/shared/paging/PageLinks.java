package com.example.demo.shared.paging;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.jspecify.annotations.Nullable;

/**
 * page と limit の一覧の応答に付ける {@code Link} ヘッダーの値を作る（RFC 8288、ADR-157）。
 *
 * <p>URL は、要求の path と query を元に {@code page} と {@code limit} だけを置き換える相対参照にする。RFC 8288 は要求の URL
 * を基準に解決するので、プロキシの配下でも公開側の URL で解決される（ADR-157）。
 */
public final class PageLinks {

  /** 最初のページの番号。 */
  private static final long FIRST_PAGE = 1;

  private PageLinks() {}

  /**
   * 該当する {@code first}、{@code prev}、{@code next}、{@code last} を、カンマでつないだ 1 つの値にする。
   *
   * <p>{@code first} と {@code prev} は 2 ページ目以降、{@code next} と {@code last}
   * は最後のページより前にだけ付ける。最後のページより後ろの {@code page} では、{@code prev} が最後のページを指す。{@code page} が 1 で 1
   * ページに収まる一覧と空の一覧は、値を持たない。
   *
   * <p>query は {@code getQueryString()} のエンコード済みの値をそのまま写す。Tomcat は {@code <}、{@code >}、{@code "} を
   * 400 で拒むので、ヘッダーを分けられない。
   *
   * @param path 要求の path（エンコード済み）
   * @param rawQuery 要求の query（エンコード済み）。ない要求は {@code null}
   * @param paging 読んだページ
   * @param totalItems 検索条件に合う全件の数
   * @return {@code Link} ヘッダーの値。付ける関係がなければ空
   */
  public static Optional<String> header(
      final String path,
      @Nullable final String rawQuery,
      final Paging paging,
      final long totalItems) {
    final long last = paging.lastPage(totalItems);
    final String rest = otherParams(rawQuery);
    final List<String> links = new ArrayList<>();
    if (paging.page() > FIRST_PAGE) {
      links.add(link(path, rest, FIRST_PAGE, paging.limit(), "first"));
      links.add(link(path, rest, Math.min(paging.page() - 1L, last), paging.limit(), "prev"));
    }
    if (paging.page() < last) {
      links.add(link(path, rest, paging.page() + 1L, paging.limit(), "next"));
      links.add(link(path, rest, last, paging.limit(), "last"));
    }
    return links.isEmpty() ? Optional.empty() : Optional.of(String.join(", ", links));
  }

  private static String link(
      final String path, final String rest, final long page, final int limit, final String rel) {
    return "<" + path + "?page=" + page + "&limit=" + limit + rest + ">; rel=\"" + rel + "\"";
  }

  /** {@code page} と {@code limit} を除いた query を、先頭に {@code &} を付けて返す。 */
  private static String otherParams(@Nullable final String rawQuery) {
    if (rawQuery == null || rawQuery.isEmpty()) {
      return "";
    }
    // Spring の UriComponentsBuilder は、エンコード済みの query を二重にエンコードするか、[ などで例外を投げるので使わない。
    final StringBuilder rest = new StringBuilder();
    for (final String param : rawQuery.split("&")) {
      final String name = URLDecoder.decode(param.split("=", 2)[0], StandardCharsets.UTF_8);
      if (!param.isEmpty() && !"page".equals(name) && !"limit".equals(name)) {
        rest.append('&').append(param);
      }
    }
    return rest.toString();
  }
}

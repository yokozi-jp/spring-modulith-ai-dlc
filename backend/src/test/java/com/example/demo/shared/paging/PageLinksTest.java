package com.example.demo.shared.paging;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** {@link PageLinks} が、ページの位置と条件の保持に合う Link ヘッダーの値を作ることを検証する。 */
class PageLinksTest {

  /** 検査に使う一覧の path。 */
  private static final String PATH = "/api/v1/current-tenant/members";

  private static String link(final String query, final long page, final String rel) {
    return "<" + PATH + "?page=" + page + "&limit=20" + query + ">; rel=\"" + rel + "\"";
  }

  @Test
  @DisplayName("最初のページは prev と first を持たず、next と last を持つ")
  void firstPage() {
    assertThat(PageLinks.header(PATH, null, new Paging(1, 20), 65))
        .hasValue(link("", 2, "next") + ", " + link("", 4, "last"));
  }

  @Test
  @DisplayName("途中のページは 4 つの rel を持つ")
  void middlePage() {
    assertThat(PageLinks.header(PATH, "page=2&limit=20", new Paging(2, 20), 65))
        .hasValue(
            String.join(
                ", ",
                link("", 1, "first"),
                link("", 1, "prev"),
                link("", 3, "next"),
                link("", 4, "last")));
  }

  @Test
  @DisplayName("最後のページは next と last を持たない")
  void lastPage() {
    assertThat(PageLinks.header(PATH, null, new Paging(4, 20), 65))
        .hasValue(link("", 1, "first") + ", " + link("", 3, "prev"));
  }

  @Test
  @DisplayName("1 ページしかない一覧と空の一覧は Link を持たない")
  void singleAndEmpty() {
    assertThat(PageLinks.header(PATH, null, new Paging(1, 20), 20)).isEmpty();
    assertThat(PageLinks.header(PATH, null, new Paging(1, 20), 0)).isEmpty();
  }

  @Test
  @DisplayName("最後のページより後ろの page は、prev が最後のページを指し、next を持たない")
  void beyondLast() {
    assertThat(PageLinks.header(PATH, null, new Paging(Integer.MAX_VALUE, 20), 65))
        .hasValue(link("", 1, "first") + ", " + link("", 4, "prev"));
  }

  @Test
  @DisplayName("パーセントエンコードした page の名前も置き換える")
  void dropsEncodedPageName() {
    assertThat(PageLinks.header(PATH, "%70age=9&limit=5", new Paging(1, 20), 40))
        .hasValue(link("", 2, "next") + ", " + link("", 2, "last"));
  }

  @Test
  @DisplayName("q と sort を保ち、page と limit だけを置き換える")
  void keepsOtherConditions() {
    assertThat(PageLinks.header(PATH, "q=a%20b&page=1&sort=-name&limit=20", new Paging(1, 20), 40))
        .hasValue(
            link("&q=a%20b&sort=-name", 2, "next") + ", " + link("&q=a%20b&sort=-name", 2, "last"));
  }
}

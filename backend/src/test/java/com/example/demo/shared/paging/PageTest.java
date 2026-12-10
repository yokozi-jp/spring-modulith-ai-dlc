package com.example.demo.shared.paging;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** {@link Page} と {@link Paging} が、全件からページを切り出し、大きな page でもあふれないことを確かめる。 */
class PageTest {

  /** 5 件の全件。 */
  private static final List<String> ALL = List.of("a", "b", "c", "d", "e");

  @ParameterizedTest(name = "page={0}, limit={1} は {2}")
  @CsvSource(
      delimiter = '|',
      value = {
        "1 | 2 | a,b",
        "2 | 2 | c,d",
        "3 | 2 | e",
        "1 | 5 | a,b,c,d,e",
        "1 | 100 | a,b,c,d,e",
      })
  @DisplayName("全件から page と limit のページを切り出し、totalItems は全件の数にする")
  void slicesThePage(final int page, final int limit, final String expected) {
    final Page<String> sliced = Page.slice(ALL, new Paging(page, limit));

    assertThat(sliced.items()).containsExactly(expected.split(","));
    assertThat(sliced.totalItems()).isEqualTo(5);
  }

  @ParameterizedTest(name = "page={0}, limit={1}")
  @CsvSource({"4, 2", "6, 1", "2147483647, 100", "2, 2147483647"})
  @DisplayName("最後のページより後ろは、空の items と同じ totalItems にする")
  void returnsEmptyItemsBeyondTheLastPage(final int page, final int limit) {
    final Page<String> sliced = Page.slice(ALL, new Paging(page, limit));

    assertThat(sliced.items()).isEmpty();
    assertThat(sliced.totalItems()).isEqualTo(5);
  }

  @Test
  @DisplayName("全件が空なら、1 ページ目も空の items と 0 件にする")
  void returnsEmptyPageOfEmptyList() {
    final Page<String> sliced = Page.slice(List.of(), new Paging(1, 20));

    assertThat(sliced.items()).isEmpty();
    assertThat(sliced.totalItems()).isZero();
  }

  @Test
  @DisplayName("offset は long で計算し、int の上限の page でもあふれない")
  void computesOffsetWithoutOverflow() {
    assertThat(new Paging(1, 20).offset()).isZero();
    assertThat(new Paging(3, 20).offset()).isEqualTo(40);
    assertThat(new Paging(Integer.MAX_VALUE, Paging.MAX_LIMIT).offset())
        .isEqualTo((Integer.MAX_VALUE - 1L) * 100L);
  }

  @Test
  @DisplayName("map は行だけを写し、totalItems を保つ")
  void mapsItemsAndKeepsTotal() {
    final Page<Integer> mapped = new Page<>(List.of("a", "bb"), 42).map(String::length);

    assertThat(mapped.items()).containsExactly(1, 2);
    assertThat(mapped.totalItems()).isEqualTo(42);
  }

  @Test
  @DisplayName("作った後に元のリストを変えても、ページの行は変わらない")
  void copiesItems() {
    final List<String> source = new ArrayList<>(List.of("a"));
    final Page<String> page = new Page<>(source, 1);
    source.add("b");

    assertThat(page.items()).containsExactly("a");
  }
}

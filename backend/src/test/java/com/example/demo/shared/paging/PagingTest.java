package com.example.demo.shared.paging;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** {@link Paging} が、全件からページを切り出し、大きな page と limit でもあふれないことを確かめる。 */
class PagingTest {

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
        "1 | 2147483647 | a,b,c,d,e",
      })
  @DisplayName("全件から page と limit のページを切り出す")
  void slicesThePage(final int page, final int limit, final String expected) {
    assertThat(new Paging(page, limit).slice(ALL)).containsExactly(expected.split(","));
  }

  @ParameterizedTest(name = "page={0}, limit={1}")
  @CsvSource({"4, 2", "6, 1", "2147483647, 100", "2147483647, 2147483647", "2, 2147483647"})
  @DisplayName("最後のページより後ろは、空のリストにする")
  void returnsEmptyBeyondTheLastPage(final int page, final int limit) {
    assertThat(new Paging(page, limit).slice(ALL)).isEmpty();
  }

  @Test
  @DisplayName("全件が空なら、1 ページ目も空のリストにする")
  void returnsEmptyPageOfEmptyList() {
    assertThat(new Paging(1, 20).slice(List.of())).isEmpty();
  }

  @Test
  @DisplayName("offset は long で計算し、int の上限の page と limit でもあふれない")
  void computesOffsetWithoutOverflow() {
    assertThat(new Paging(1, 20).offset()).isZero();
    assertThat(new Paging(3, 20).offset()).isEqualTo(40);
    assertThat(new Paging(Integer.MAX_VALUE, Paging.MAX_LIMIT).offset())
        .isEqualTo((Integer.MAX_VALUE - 1L) * 100L);
    assertThat(new Paging(Integer.MAX_VALUE, Integer.MAX_VALUE).offset())
        .isEqualTo((Integer.MAX_VALUE - 1L) * Integer.MAX_VALUE);
  }
}

package com.example.demo.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * 一つの PMD の規則を抑止する場所が {@link #LIMIT} か所を超えないことを確かめる。
 *
 * <p>同じ規則を同じ理由で何か所も抑止するのは、規則か設定がこのコードの書き方に合っていないためである。抑止を足し続けず、規則の除外か設定を ruleset に移す。
 */
class PmdSuppressionLimitTest {

  /** 一つの規則を抑止してよい場所の数。 */
  private static final int LIMIT = 5;

  /** {@link #LIMIT} を超えて抑止してよい規則と、その理由。 */
  private static final Map<String, String> ABOVE_LIMIT =
      Map.of(
          "PMD.AvoidCatchingGenericException",
          "定期の実行が例外を数える、1 回の実行が終了コードを返すなど、境界ごとに理由の違う catch であり、規則は境界でない catch を止め続けるため");

  /** 手で書いた Java のソース。Gradle のテストは backend を作業ディレクトリにして動く。 */
  private static final List<Path> SOURCES =
      List.of(Path.of("src/main/java"), Path.of("src/test/java"));

  /** {@code @SuppressWarnings} の値。 */
  private static final Pattern ANNOTATION =
      Pattern.compile("@SuppressWarnings\\s*\\((.*?)\\)", Pattern.DOTALL);

  /** PMD の抑止のトークン。規則の名前のない {@code "PMD"} はすべての規則を抑える。 */
  private static final Pattern TOKEN = Pattern.compile("\"(PMD(?:\\.\\w+)?)\"");

  /** 行のすべての規則を抑える NOPMD のコメント。 */
  private static final Pattern NOPMD = Pattern.compile("//\\s*NOPMD");

  @Test
  @DisplayName("一つの PMD の規則を抑止する場所は 5 か所までで、5 か所を超えてよい規則は今も超えている")
  void eachRuleIsSuppressedAtMostFiveTimes() {
    assertThat(
            problems(SOURCES.stream().flatMap(PmdSuppressionLimitTest::read).toList(), ABOVE_LIMIT))
        .isEmpty();
  }

  @Test
  @DisplayName("6 か所で抑止した規則を、規則の名前、数、ruleset へ移す直し方とともに報告する")
  void reportsRuleSuppressedSixTimes() {
    final List<Suppression> found = new ArrayList<>();
    for (int index = 1; index <= LIMIT + 1; index++) {
      found.addAll(
          suppressions(
              "Fixture" + index + ".java",
              "@SuppressWarnings({\n  \"PMD.ShortMethodName\",\n  \"unused\"\n})\nclass A {} // NOPMD"));
    }

    final List<String> problems = problems(found, Map.of());

    assertThat(problems).hasSize(2);
    assertThat(problems.get(0)).startsWith("NOPMD：6 か所で抑止している");
    assertThat(problems.get(1))
        .startsWith("PMD.ShortMethodName：6 か所で抑止している（上限は 5 か所）")
        .contains("直し方：抑止を消し、規則の除外か設定を backend/config/pmd/ruleset.xml に移す")
        .contains("Fixture1.java:1", "Fixture6.java:1");
  }

  @Test
  @DisplayName("5 か所を超えてよい規則が 5 か所以下になったら、除外を消すよう報告する")
  void reportsAllowanceNoLongerNeeded() {
    assertThat(
            problems(
                suppressions("A.java", "@SuppressWarnings(\"PMD.DataClass\")"),
                Map.of("PMD.DataClass", "理由")))
        .singleElement()
        .asString()
        .startsWith("PMD.DataClass：1 か所しか抑止していない");
  }

  /** 抑止の数の誤りを、規則の名前で始まる文で返す。 */
  private static List<String> problems(
      final List<Suppression> found, final Map<String, String> aboveLimit) {
    final Map<String, List<String>> byToken =
        found.stream()
            .collect(
                Collectors.groupingBy(
                    Suppression::token,
                    TreeMap::new,
                    Collectors.mapping(Suppression::location, Collectors.toList())));
    final List<String> problems = new ArrayList<>();
    byToken.forEach((token, locations) -> {
      if (locations.size() > LIMIT && !aboveLimit.containsKey(token)) {
        problems.add(
            token
                + "："
                + locations.size()
                + " か所で抑止している（上限は "
                + LIMIT
                + " か所）。同じ規則を何か所も抑止するのは、規則か設定がこのコードの書き方に合っていないため。"
                + "直し方：抑止を消し、規則の除外か設定を backend/config/pmd/ruleset.xml に移す"
                + "（テストのコードだけに合わない規則は main-ruleset.xml で本番のコードだけに当てる）。場所："
                + locations);
      }
    });
    aboveLimit.keySet().stream()
        .filter(token -> byToken.getOrDefault(token, List.of()).size() <= LIMIT)
        .sorted()
        .forEach(token ->
            problems.add(
                token
                    + "："
                    + byToken.getOrDefault(token, List.of()).size()
                    + " か所しか抑止していない。上限を超えてよい規則を残すと、次に増えた抑止を見逃すため。"
                    + "直し方：PmdSuppressionLimitTest の ABOVE_LIMIT から消す"));
    return problems;
  }

  /** ソースの PMD の抑止を、抑止のトークンごとに返す。 */
  private static List<Suppression> suppressions(final String file, final String source) {
    final List<Suppression> found = new ArrayList<>();
    final Matcher annotation = ANNOTATION.matcher(source);
    while (annotation.find()) {
      final Matcher tokens = TOKEN.matcher(annotation.group(1));
      while (tokens.find()) {
        found.add(new Suppression(tokens.group(1), location(file, source, annotation.start())));
      }
    }
    final Matcher nopmd = NOPMD.matcher(source);
    while (nopmd.find()) {
      found.add(new Suppression("NOPMD", location(file, source, nopmd.start())));
    }
    return found;
  }

  private static String location(final String file, final String source, final int offset) {
    return file + ":" + (source.substring(0, offset).chars().filter(c -> c == '\n').count() + 1);
  }

  private static Stream<Suppression> read(final Path root) {
    try (Stream<Path> files = Files.walk(root)) {
      return files
          .filter(file -> file.toString().endsWith(".java"))
          .sorted()
          .flatMap(file -> {
            try {
              return suppressions(file.toString(), Files.readString(file, StandardCharsets.UTF_8))
                  .stream();
            } catch (IOException e) {
              throw new UncheckedIOException(e);
            }
          })
          .toList()
          .stream();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /**
   * 一つの規則の一つの抑止。
   *
   * @param token 抑止のトークン（{@code PMD.<規則>}、すべての規則を抑える {@code PMD}、{@code NOPMD}）
   * @param location 抑止を書いたファイルと行
   */
  private record Suppression(String token, String location) {}
}

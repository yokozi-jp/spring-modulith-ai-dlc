package com.example.demo.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * 一つの PMD の規則を抑止する場所が {@link #LIMIT} か所を超えないことを確かめる。
 *
 * <p>同じ規則を同じ理由で何か所も抑止するのは、規則か設定がこのコードの書き方に合っていないためである。抑止を足し続けず、規則の除外か設定を ruleset に移す。
 *
 * <p>PMD と同じく、{@code @SuppressWarnings} の {@code "PMD.<規則>"}、{@code "PMD"}、{@code "all"} と、{@code
 * //} のコメントの中の NOPMD を数える。PMD が抑止として扱わない、コメント（Javadoc を含む）の中の {@code @SuppressWarnings}
 * と、文字列とブロックのコメントの中の NOPMD は数えない。
 */
class PmdSuppressionLimitTest {

  /** 一つの規則を抑止してよい場所の数。 */
  private static final int LIMIT = 5;

  /**
   * {@link #LIMIT} を超えて抑止してよい規則と、その規則の上限の数。
   *
   * <p>抑止ごとに理由が違い、ruleset で除くか設定すると止めたい書き方まで通る規則だけを、理由のコメントと一緒に足す。上限は足した時点の抑止の数にする。
   */
  private static final Map<String, Integer> ABOVE_LIMIT =
      Map.of(
          // 定期の実行が例外を数える、1 回の実行が終了コードを返すなど、境界ごとに理由の違う catch であり、
          // 規則は境界でない catch を止め続けるため。
          "PMD.AvoidCatchingGenericException", 9);

  /** 手で書いた Java のソース。Gradle のテストは backend を作業ディレクトリにして動く。 */
  private static final List<Path> SOURCES =
      List.of(Path.of("src/main/java"), Path.of("src/test/java"));

  /**
   * コメント、テキストブロック、文字列、文字の字句。コメントを抑止の注釈として読まず、文字列の中の {@code //} をコメントとして読まないために使う。
   *
   * <p>ponytail: Java の字句解析器ではなく正規表現である。テキストブロックの中の {@code @SuppressWarnings("PMD.<規則>")}
   * は数えすぎる（場所を報告して落ちる側）。数えすぎや数え漏れが実際に起きたら、PMD の Java の構文木で読む。
   */
  private static final Pattern LEXEME =
      Pattern.compile(
          "//[^\\n]*|/\\*.*?\\*/|\"\"\".*?\"\"\"|\"(?:\\\\.|[^\"\\\\\\n])*\"|'(?:\\\\.|[^'\\\\\\n])*'",
          Pattern.DOTALL);

  /** {@code @SuppressWarnings} の値。 */
  private static final Pattern ANNOTATION =
      Pattern.compile("@(?:java\\.lang\\.)?SuppressWarnings\\s*\\((.*?)\\)", Pattern.DOTALL);

  /**
   * PMD の抑止のトークン。規則の名前のない {@code "PMD"} と {@code "all"} はすべての規則を抑える。
   *
   * <p>ponytail: PMD が一部の規則の抑止としても扱う {@code "unused"}、{@code "serial"}、{@code "fallthrough"}
   * は、javac と Error Prone の抑止でもあり、数えない。PMD の抑止として増えたら、PMD が対応づける規則の名前で数える。
   */
  private static final Pattern TOKEN = Pattern.compile("\"(PMD(?:\\.\\w+)?|all)\"");

  @Test
  @DisplayName(
      "一つの PMD の規則を抑止する場所は "
          + LIMIT
          + " か所までで、ABOVE_LIMIT の規則は書いた上限ちょうどで、その上限は "
          + LIMIT
          + " か所を超えている")
  void eachRuleIsSuppressedWithinItsLimit() {
    assertThat(
            problems(SOURCES.stream().flatMap(root -> read(root).stream()).toList(), ABOVE_LIMIT))
        .isEmpty();
  }

  @Test
  @DisplayName("上限を 1 か所超えた規則を、規則の名前、数、ruleset へ移す直し方とともに報告する")
  void reportsRuleSuppressedAboveLimit() {
    final List<String> problems =
        problems(
            inFiles(
                LIMIT + 1,
                "@SuppressWarnings({\n  \"PMD.ShortMethodName\",\n  \"unused\"\n})\nclass A {} // NOPMD"),
            Map.of());

    assertThat(problems).hasSize(2);
    assertThat(problems.get(0)).startsWith("NOPMD：" + (LIMIT + 1) + " か所で抑止している");
    assertThat(problems.get(1))
        .startsWith("PMD.ShortMethodName：" + (LIMIT + 1) + " か所で抑止している（上限は " + LIMIT + " か所）")
        .contains("直し方：抑止を消し、規則の除外か設定を backend/config/pmd/ruleset.xml に移す")
        .contains("Fixture1.java:1", "Fixture" + (LIMIT + 1) + ".java:1");
  }

  @Test
  @DisplayName("上限を超えてよい規則も、ABOVE_LIMIT に書いた上限を超えたら報告する")
  void reportsAllowedRuleAboveItsCap() {
    assertThat(
            problems(
                inFiles(LIMIT + 2, "@SuppressWarnings(\"PMD.DataClass\")"),
                Map.of("PMD.DataClass", LIMIT + 1)))
        .singleElement()
        .asString()
        .startsWith("PMD.DataClass：" + (LIMIT + 2) + " か所で抑止している（上限は " + (LIMIT + 1) + " か所）");
  }

  @Test
  @DisplayName("上限を超えてよい規則が " + LIMIT + " か所以下になったら、ABOVE_LIMIT から消すよう報告する")
  void reportsAllowanceNoLongerNeeded() {
    assertThat(
            problems(
                inFiles(1, "@SuppressWarnings(\"PMD.DataClass\")"),
                Map.of("PMD.DataClass", LIMIT + 1)))
        .singleElement()
        .asString()
        .startsWith("PMD.DataClass：1 か所しか抑止していない");
  }

  @Test
  @DisplayName("上限を超えてよい規則の抑止が上限より減ったら、上限を下げるよう報告する")
  void reportsAllowanceHigherThanCount() {
    assertThat(
            problems(
                inFiles(LIMIT + 1, "@SuppressWarnings(\"PMD.DataClass\")"),
                Map.of("PMD.DataClass", LIMIT + 3)))
        .singleElement()
        .asString()
        .startsWith("PMD.DataClass：" + (LIMIT + 1) + " か所に減ったのに、上限が " + (LIMIT + 3) + " か所のまま")
        .endsWith("ABOVE_LIMIT の上限を " + (LIMIT + 1) + " に下げる");
  }

  @Test
  @DisplayName("抑止を一つも読めなければ、ABOVE_LIMIT に依らず報告する")
  void reportsEmptyScan() {
    assertThat(problems(List.of(), Map.of())).singleElement().asString().startsWith("抑止を一つも読めていない");
  }

  @Test
  @DisplayName("PMD が抑止として扱う、java.lang で修飾した注釈、all、理由の後ろの NOPMD を数える")
  void countsSuppressionsThatPmdHonors() {
    assertThat(
            suppressions(
                    "A.java",
                    "@java.lang.SuppressWarnings(\"PMD.DataClass\")\n"
                        + "@SuppressWarnings(\"all\")\n"
                        + "class A {} // 理由 NOPMD")
                .stream()
                .map(Suppression::token))
        .containsExactlyInAnyOrder("PMD.DataClass", "PMD", "NOPMD");
  }

  @Test
  @DisplayName("PMD が抑止として扱わない、Javadoc の中の注釈、文字列の中の NOPMD、ブロックのコメントの NOPMD を数えない")
  void ignoresTextThatPmdDoesNotHonor() {
    assertThat(
            suppressions(
                "A.java",
                "/** {@code @SuppressWarnings(\"PMD.DataClass\")} */\n"
                    + "class A {\n  String s = \"// NOPMD\";\n  int i; /* NOPMD */\n}"))
        .isEmpty();
  }

  /** 抑止の数の誤りを、規則の名前で始まる文で返す。 */
  private static List<String> problems(
      final List<Suppression> found, final Map<String, Integer> aboveLimit) {
    if (found.isEmpty()) {
      return List.of(
          "抑止を一つも読めていない。読む場所を誤ると、上限を超えた抑止を見逃すため。"
              + "直し方：SOURCES と、Gradle のテストの作業ディレクトリ（backend）を確かめる");
    }
    final Map<String, List<String>> byToken =
        found.stream()
            .collect(
                Collectors.groupingBy(
                    Suppression::token,
                    TreeMap::new,
                    Collectors.mapping(Suppression::location, Collectors.toList())));
    final List<String> problems = new ArrayList<>();
    byToken.forEach((token, locations) -> {
      final int cap = aboveLimit.getOrDefault(token, LIMIT);
      if (locations.size() > cap) {
        problems.add(
            token
                + "："
                + locations.size()
                + " か所で抑止している（上限は "
                + cap
                + " か所）。同じ規則を何か所も抑止するのは、規則か設定がこのコードの書き方に合っていないため。"
                + "直し方：抑止を消し、規則の除外か設定を backend/config/pmd/ruleset.xml に移す"
                + "（テストのコードだけに合わない規則は backend/config/pmd/test-ruleset.xml で除く）。場所："
                + locations);
      }
    });
    new TreeMap<>(aboveLimit)
        .forEach((token, cap) -> {
          final int count = byToken.getOrDefault(token, List.of()).size();
          if (count <= LIMIT) {
            problems.add(
                token
                    + "："
                    + count
                    + " か所しか抑止していない。上限を超えてよい規則を残すと、次に増えた抑止を見逃すため。"
                    + "直し方：PmdSuppressionLimitTest の ABOVE_LIMIT から消す");
          } else if (count < cap) {
            problems.add(
                token
                    + "："
                    + count
                    + " か所に減ったのに、上限が "
                    + cap
                    + " か所のまま。上限が残ると、減らした分の抑止が、気付かれずに戻るため。"
                    + "直し方：PmdSuppressionLimitTest の ABOVE_LIMIT の上限を "
                    + count
                    + " に下げる");
          }
        });
    return problems;
  }

  /** {@code count} 個のファイルに同じソースを書いたときの抑止を返す。 */
  private static List<Suppression> inFiles(final int count, final String source) {
    return IntStream.rangeClosed(1, count)
        .boxed()
        .flatMap(index -> suppressions("Fixture" + index + ".java", source).stream())
        .toList();
  }

  /** ソースの PMD の抑止を、抑止のトークンごとに返す。PMD は、{@code //} のコメントのどこかに NOPMD があれば、その行の違反を抑える。 */
  private static List<Suppression> suppressions(final String file, final String source) {
    final List<Suppression> found = new ArrayList<>();
    final char[] code = source.toCharArray();
    final Matcher lexeme = LEXEME.matcher(source);
    while (lexeme.find()) {
      final String text = lexeme.group();
      if (text.startsWith("//") && text.contains("NOPMD")) {
        found.add(new Suppression("NOPMD", location(file, source, lexeme.start())));
      }
      if (text.startsWith("/")) {
        Arrays.fill(code, lexeme.start(), lexeme.end(), ' ');
      }
    }
    final Matcher annotation = ANNOTATION.matcher(new String(code));
    while (annotation.find()) {
      final Matcher tokens = TOKEN.matcher(annotation.group(1));
      while (tokens.find()) {
        found.add(
            new Suppression(
                "all".equals(tokens.group(1)) ? "PMD" : tokens.group(1),
                location(file, source, annotation.start())));
      }
    }
    return found;
  }

  private static String location(final String file, final String source, final int offset) {
    return file + ":" + (source.substring(0, offset).chars().filter(c -> c == '\n').count() + 1);
  }

  private static List<Suppression> read(final Path root) {
    try (Stream<Path> files = Files.walk(root)) {
      return files
          .filter(file -> file.toString().endsWith(".java"))
          .sorted()
          .flatMap(file -> suppressions(file.toString(), readString(file)).stream())
          .toList();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private static String readString(final Path file) {
    try {
      return Files.readString(file, StandardCharsets.UTF_8);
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

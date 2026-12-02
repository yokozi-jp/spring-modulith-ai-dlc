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
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * docs、スキル、steering が backend を指す参照が実在することを確かめる。
 *
 * <p>規則やクラスの名前を変えたり移したりした変更が、docs の「［ArchUnit
 * で検査：…］」やファイルのパスを古いまま残すと、エージェントは存在しない検査を信じるか、無いファイルを探す。
 */
class DocsReferenceTest {

  /** リポジトリのルート。Gradle のテストは backend を作業ディレクトリにして動く。 */
  private static final Path REPOSITORY_ROOT = Path.of("..");

  /** テストのソースのルート。 */
  private static final Path TEST_SOURCES = REPOSITORY_ROOT.resolve("backend/src/test/java");

  /** 検査の主張の書き方。種類と、読点で区切った名前の並びを取る。 */
  private static final Pattern CLAIM_PATTERN =
      Pattern.compile("［(?<kind>ArchUnit|テスト|Error Prone) で検査：(?<list>[^］]+)］");

  /** backend のソースのパス。glob と {@code <…>} の置き換えの印を含むものは除く。 */
  private static final Pattern BACKEND_PATH =
      Pattern.compile("(?<![\\w/.-])backend/src/[\\w./@-]+\\.\\w+");

  /** 参照を探す、リポジトリのルートからのディレクトリとファイル。 */
  private static final List<String> REFERRING = List.of("docs", ".agents", ".kiro", "AGENTS.md");

  @Test
  @DisplayName("docs の「ArchUnit で検査」「テストで検査」「Error Prone で検査」の名前が backend にある")
  void claimedChecksExist() throws IOException {
    final Map<String, Path> testSources = testSourcesBySimpleName();
    final String gradle =
        Files.readString(REPOSITORY_ROOT.resolve("backend/build.gradle"), StandardCharsets.UTF_8);
    final List<String> missing =
        markdown(REPOSITORY_ROOT.resolve("docs"))
            .flatMap(DocsReferenceTest::claims)
            .filter(claim ->
                claim.errorProne()
                    ? !gradle.contains(claim.owner())
                    : !declares(testSources.get(claim.owner()), claim.member()))
            .map(Claim::toString)
            .toList();
    assertThat(missing)
        .as(
            "docs が名前で示す検査が backend のテストか backend/build.gradle にない。"
                + "規則やテストの名前を変えたら、docs の主張も同じ変更で直す（規約：docs/backend/architecture-tests.md）")
        .isEmpty();
  }

  @Test
  @DisplayName("docs、スキル、steering が示す backend/src のファイルがある")
  void referencedBackendFilesExist() {
    final List<String> missing =
        REFERRING.stream()
            .map(REPOSITORY_ROOT::resolve)
            .filter(Files::exists)
            .flatMap(DocsReferenceTest::markdown)
            .flatMap(DocsReferenceTest::backendPaths)
            .toList();
    assertThat(missing).as("docs、スキル、steering が無いファイルを指す。ファイルを移したら、指す側のパスも同じ変更で直す").isEmpty();
  }

  /**
   * docs の検査の主張の 1 つの名前。
   *
   * @param where 書いたファイルと行
   * @param errorProne Error Prone の検査の名前なら true
   * @param owner テストのクラスの単純名か、Error Prone の検査の名前
   * @param member 規則のフィールドかテストのメソッドの名前。クラスだけを示すときは空
   */
  private record Claim(String where, boolean errorProne, String owner, String member) {

    @Override
    public String toString() {
      return where + " " + owner + (member.isEmpty() ? "" : "." + member);
    }
  }

  /** Markdown の検査の主張を返す。クラスを省いた名前は、同じ主張の前の名前のクラスを引き継ぐ。 */
  private static Stream<Claim> claims(final Path doc) {
    final List<Claim> claims = new ArrayList<>();
    final List<String> lines = lines(doc);
    for (int index = 0; index < lines.size(); index++) {
      final Matcher matcher = CLAIM_PATTERN.matcher(lines.get(index));
      while (matcher.find()) {
        final String where = REPOSITORY_ROOT.relativize(doc) + ":" + (index + 1);
        final boolean errorProne = "Error Prone".equals(matcher.group("kind"));
        String owner = "";
        for (final String name : names(matcher.group("list"))) {
          final Claim claim = claim(where, errorProne, owner, name);
          owner = claim.owner();
          claims.add(claim);
        }
      }
    }
    return claims.stream();
  }

  /** 名前を、クラスとメンバーに分ける。小文字で始まりクラスを持たない名前は、前のクラスのメンバーとする。 */
  private static Claim claim(
      final String where, final boolean errorProne, final String previousOwner, final String name) {
    if (errorProne) {
      return new Claim(where, true, name, "");
    }
    final int dot = name.indexOf('.');
    if (dot >= 0) {
      return new Claim(where, false, name.substring(0, dot), name.substring(dot + 1));
    }
    return Character.isLowerCase(name.charAt(0))
        ? new Claim(where, false, previousOwner, name)
        : new Claim(where, false, name, "");
  }

  /** ファイルの行を返す。 */
  private static List<String> lines(final Path file) {
    try {
      return Files.readAllLines(file, StandardCharsets.UTF_8);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** 主張の並びを名前にする。読点で区切り、名前の後ろの括弧や空白からの説明を落とす。 */
  private static List<String> names(final String list) {
    return Arrays.stream(list.split("、"))
        .map(item -> item.replaceFirst("[（(\\s].*$", "").trim())
        .filter(item -> !item.isEmpty())
        .toList();
  }

  /** テストのソースを単純名で引く表を作る。 */
  private static Map<String, Path> testSourcesBySimpleName() throws IOException {
    try (Stream<Path> files = Files.walk(TEST_SOURCES)) {
      return files
          .filter(file -> file.toString().endsWith(".java"))
          .collect(
              Collectors.toMap(
                  file -> file.getFileName().toString().replace(".java", ""),
                  file -> file,
                  (first, second) -> first));
    }
  }

  /** クラスがあり、名前が空でなければその名前のフィールドかメソッドを宣言していることを、コンパイルしたクラスで確かめる。 */
  private static boolean declares(final Path source, final String member) {
    if (source == null) {
      return false;
    }
    final String name =
        TEST_SOURCES.relativize(source).toString().replace(".java", "").replace('/', '.');
    try {
      final Class<?> type = Class.forName(name);
      return member.isEmpty()
          || Arrays.stream(type.getDeclaredFields()).anyMatch(f -> f.getName().equals(member))
          || Arrays.stream(type.getDeclaredMethods()).anyMatch(m -> m.getName().equals(member));
    } catch (ClassNotFoundException e) {
      return false;
    }
  }

  /** ディレクトリの下の Markdown を返す。ファイルならそのファイルだけを返す。 */
  private static Stream<Path> markdown(final Path root) {
    try (Stream<Path> files = Files.walk(root)) {
      return files
          .filter(file -> file.toString().endsWith(".md"))
          .filter(file -> !file.toString().contains("node_modules"))
          .toList()
          .stream();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** Markdown が示す backend/src のパスのうち、無いものを「ファイル:行 パス」で返す。 */
  private static Stream<String> backendPaths(final Path doc) {
    final List<String> lines = lines(doc);
    final List<String> missing = new ArrayList<>();
    for (int index = 0; index < lines.size(); index++) {
      final Matcher matcher = BACKEND_PATH.matcher(lines.get(index));
      while (matcher.find()) {
        final String path = matcher.group();
        if (!Files.exists(REPOSITORY_ROOT.resolve(path))) {
          missing.add(REPOSITORY_ROOT.relativize(doc) + ":" + (index + 1) + " " + path);
        }
      }
    }
    return missing.stream();
  }
}

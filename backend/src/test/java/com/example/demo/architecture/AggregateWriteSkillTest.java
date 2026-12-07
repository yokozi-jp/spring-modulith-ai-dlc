package com.example.demo.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * 集約の保存の検証スキルが、{@code TableWriter.update} を呼ぶ Repository をすべて挙げることを確かめる。
 *
 * <p>呼び出し元を足してもスキルの {@code covered-files.txt} に足さないと、その Repository の変更はモデルとのずれとして検出されない。
 */
class AggregateWriteSkillTest {

  /** リポジトリのルート。Gradle のテストは backend を作業ディレクトリにして動く。 */
  private static final Path REPOSITORY_ROOT = Path.of("..");

  @Test
  @DisplayName("TableWriter.update を呼ぶ Repository が、スキルの covered-files.txt にある")
  void skillListsEveryTableWriterUpdateCaller() throws IOException {
    final String covered =
        Files.readString(
            REPOSITORY_ROOT.resolve(
                ".agents/skills/formal-verify-aggregate-write/covered-files.txt"),
            StandardCharsets.UTF_8);
    try (Stream<Path> files = Files.walk(REPOSITORY_ROOT.resolve("backend/src/main/java"))) {
      final List<String> unlisted =
          files
              .filter(file -> file.toString().endsWith("Repository.java"))
              .filter(AggregateWriteSkillTest::callsTableWriterUpdate)
              .map(file -> REPOSITORY_ROOT.relativize(file).toString())
              .filter(path -> !covered.contains(path))
              .toList();
      assertThat(unlisted)
          .as(
              "TableWriter.update を呼ぶ Repository が、.agents/skills/formal-verify-aggregate-write/covered-files.txt"
                  + " にない。保存の順序がモデルと同じかを確かめ、covered-files.txt と SKILL.md の呼び出し元の説明に足す")
          .isEmpty();
    }
  }

  private static boolean callsTableWriterUpdate(final Path file) {
    try {
      return Files.readString(file, StandardCharsets.UTF_8).contains("tableWriter.update(");
    } catch (IOException e) {
      throw new java.io.UncheckedIOException(e);
    }
  }
}

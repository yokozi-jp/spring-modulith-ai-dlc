package com.example.demo.testkit;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

/**
 * 開発用と compose-test の compose が、同じ service に同じイメージ（tag と digest）を使うことを確かめる。
 *
 * <p>compose-test のイメージは Gradle のテストと E2E の正本である（ADR-085）。開発用が別の版へ進むと、手元で動くものと CI
 * で確かめるものが食い違う。Dependabot は digest と major を別の Pull Request にするため、片方だけ更新されうる。
 */
class ComposeImagesTest {

  /** 開発用の compose。作業ディレクトリは {@code backend}。 */
  private static final Path DEV_COMPOSE = Path.of("../docker/compose.yml");

  /** compose-test の compose。 */
  private static final Path TEST_COMPOSE = Path.of("../docker/compose-test.yml");

  @Test
  @DisplayName("両方の compose にある service は、同じイメージを使う")
  void sharedServicesUseSameImage() throws IOException {
    final Map<String, String> dev = images(DEV_COMPOSE);
    final Map<String, String> test = images(TEST_COMPOSE);
    final Set<String> shared =
        dev.keySet().stream().filter(test::containsKey).collect(Collectors.toSet());

    assertThat(shared).as("両方にある service").contains("postgres", "keycloak", "wiremock");
    assertThat(shared.stream().collect(Collectors.toMap(Function.identity(), dev::get)))
        .as("開発用のイメージ")
        .isEqualTo(shared.stream().collect(Collectors.toMap(Function.identity(), test::get)));
  }

  /** {@code build} を持たず {@code image} だけを持つ service の、名前とイメージ。 */
  @SuppressWarnings("unchecked")
  private static Map<String, String> images(final Path compose) throws IOException {
    try (Reader reader = Files.newBufferedReader(compose)) {
      final Map<String, Object> root = new Yaml().load(reader);
      final Map<String, Map<String, Object>> services =
          (Map<String, Map<String, Object>>) root.get("services");
      return services.entrySet().stream()
          .filter(e -> e.getValue().get("image") instanceof String)
          .filter(e -> !e.getValue().containsKey("build"))
          .collect(Collectors.toMap(Map.Entry::getKey, e -> (String) e.getValue().get("image")));
    }
  }
}

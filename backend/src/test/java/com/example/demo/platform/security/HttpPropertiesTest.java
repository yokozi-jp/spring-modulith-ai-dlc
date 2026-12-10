package com.example.demo.platform.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import java.io.IOException;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.ConfigurationPropertySources;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.util.unit.DataSize;

/** {@link SecurityConfig.HttpProperties} の結び付きと値の検査を、Spring を起動せずに検証する。 */
class HttpPropertiesTest {

  @Test
  @DisplayName("application.yaml の app.http は、上限を持つ HttpProperties に結び付く")
  void bindsFromApplicationYaml() throws IOException {
    final List<PropertySource<?>> sources =
        new YamlPropertySourceLoader()
            .load("application", new ClassPathResource("application.yaml"));
    final SecurityConfig.HttpProperties properties =
        new Binder(ConfigurationPropertySources.from(sources))
            .bind("app.http", SecurityConfig.HttpProperties.class)
            .get();

    assertThat(properties.maxRequestBodySize()).isGreaterThan(DataSize.ofBytes(0));
  }

  @Test
  @DisplayName("負の上限は、すべての本文を拒否してしまうので起動時に拒否する")
  void rejectsNegativeLimit() {
    assertThatIllegalArgumentException()
        .isThrownBy(() -> new SecurityConfig.HttpProperties(DataSize.ofBytes(-1)));
  }

  @Test
  @DisplayName("未設定は Bean Validation の @NotNull に任せ、この検査では拒否しない")
  void leavesNullToBeanValidation() {
    assertThat(new SecurityConfig.HttpProperties(null).maxRequestBodySize()).isNull();
  }
}

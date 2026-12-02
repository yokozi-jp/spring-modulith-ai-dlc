package com.example.demo.platform.security;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.ConfigurationPropertySources;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;

/**
 * application.yaml の {@code app.session} が {@link SecurityConfig.SessionLifetimeProperties}
 * に結び付くことを、Spring を起動せずに検証する。
 */
class SessionLifetimePropertiesTest {

  @Test
  @DisplayName("セッションの最長の期間は 8 時間である")
  void sessionMaxLifetimeIsEightHours() throws IOException {
    final List<PropertySource<?>> sources =
        new YamlPropertySourceLoader()
            .load("application", new ClassPathResource("application.yaml"));
    final SecurityConfig.SessionLifetimeProperties properties =
        new Binder(ConfigurationPropertySources.from(sources))
            .bind("app.session", SecurityConfig.SessionLifetimeProperties.class)
            .get();

    assertThat(properties.maxLifetime()).isEqualTo(Duration.ofHours(8));
  }
}

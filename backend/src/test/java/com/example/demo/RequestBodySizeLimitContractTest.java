package com.example.demo;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.demo.testkit.SharedTestConfiguration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.util.unit.DataSize;

/** {@code RequestBodySizeLimitFilter} が認証より前に、設定した上限で本文を拒否することを検証する。 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(SharedTestConfiguration.class)
class RequestBodySizeLimitContractTest {

  /** 設定した上限のバイト数。 */
  @Value("${app.http.max-request-body-size}")
  private DataSize limit;

  /** 実際の Spring MVC と Security filter chain を通すクライアント。 */
  @Autowired private MockMvc mockMvc;

  @Test
  @DisplayName("上限を超える本文は、未認証でも 401 ではなく 413 になる")
  void oversizedBodyIsRejectedBeforeAuthentication() throws Exception {
    mockMvc
        .perform(
            post("/api/v1/ledgers")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(new byte[(int) limit.toBytes() + 1]))
        .andExpect(status().isContentTooLarge());
  }

  @Test
  @DisplayName("上限ちょうどの本文は拒否されず、認証の検査まで進み 401 になる")
  void bodyAtLimitReachesAuthentication() throws Exception {
    mockMvc
        .perform(
            post("/api/v1/ledgers")
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(new byte[(int) limit.toBytes()]))
        .andExpect(status().isUnauthorized());
  }
}

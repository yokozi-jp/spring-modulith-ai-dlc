package com.example.demo.tenancy.presentation.web;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.demo.testkit.AppUsers;
import com.example.demo.testkit.ContractCase;
import com.example.demo.testkit.SharedTestConfiguration;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.bind.annotation.RequestMethod;

/**
 * ログインした利用者の API が、テナントを選ぶ前の利用者に、利用者の ID と IdP の claim の名前とメールアドレスを返すことを、実際の Security filter chain
 * で検証する。本文は全体を STRICT で比べ、値のない項目が {@code null} で出ても落ちるようにする。
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(SharedTestConfiguration.class)
class CurrentUserApiTest {

  /** ログインした利用者の API。 */
  private static final String CURRENT_USER = "/api/v1/current-user";

  /** 実際の Spring MVC と Security filter chain を通すクライアント。 */
  @Autowired private MockMvc mockMvc;

  @Test
  @DisplayName("テナントを選ぶ前の利用者に、利用者の ID と name と email の claim を、キャッシュさせずに返す")
  @ContractCase(method = RequestMethod.GET, path = CURRENT_USER, status = 200)
  void returnsNameAndEmailClaimsBeforeTenantSelection() throws Exception {
    findCurrentUser(
            Map.of("name", "山田 太郎", "preferred_username", "taro", "email", "taro@example.com"))
        .andExpect(status().isOk())
        .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")))
        .andExpect(
            content()
                .json(
                    "{\"userId\": \"%s\", \"name\": \"山田 太郎\", \"email\": \"taro@example.com\"}"
                        .formatted(AppUsers.USER_ID),
                    JsonCompareMode.STRICT));
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("claimsWithoutName")
  @DisplayName("name の claim がないか空白だけなら、preferred_username の claim を名前として返し、email を省く")
  void fallsBackToPreferredUsername(final String label, final Map<String, Object> claims)
      throws Exception {
    findCurrentUser(claims)
        .andExpect(status().isOk())
        .andExpect(
            content()
                .json(
                    "{\"userId\": \"%s\", \"name\": \"taro\"}".formatted(AppUsers.USER_ID),
                    JsonCompareMode.STRICT));
  }

  @Test
  @DisplayName("名前とメールアドレスの claim がなければ、name と email を省き、利用者の ID だけを返す")
  void omitsNameAndEmailWithoutClaims() throws Exception {
    findCurrentUser(Map.of())
        .andExpect(status().isOk())
        .andExpect(
            content()
                .json("{\"userId\": \"%s\"}".formatted(AppUsers.USER_ID), JsonCompareMode.STRICT));
  }

  private static Stream<Arguments> claimsWithoutName() {
    return Stream.of(
        Arguments.of("name がない", Map.of("preferred_username", "taro")),
        Arguments.of("name が空文字", Map.of("name", "", "preferred_username", "taro")),
        Arguments.of("name が空白だけ", Map.of("name", " \t", "preferred_username", "taro")));
  }

  /** ID トークンに {@code claims} を持ち、テナントを選ぶ前の利用者で、ログインした利用者を読む。 */
  private ResultActions findCurrentUser(final Map<String, Object> claims) throws Exception {
    return mockMvc.perform(get(CURRENT_USER).with(AppUsers.beforeTenantSelection(claims)));
  }
}

package com.example.demo;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.example.demo.harness.HarnessModule;
import com.example.demo.shared.security.TenantMismatchException;
import com.example.demo.testkit.AppUsers;
import com.example.demo.testkit.CapturedLogRecords;
import com.example.demo.testkit.CapturedSpans;
import com.example.demo.testkit.ReinstallLogAppenderExtension;
import com.example.demo.testkit.SharedTestConfiguration;
import io.micrometer.observation.Observation;
import io.micrometer.observation.ObservationRegistry;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.api.logs.Severity;
import io.opentelemetry.api.trace.SpanKind;
import io.opentelemetry.sdk.logs.data.LogRecordData;
import io.opentelemetry.sdk.trace.data.SpanData;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import lombok.extern.slf4j.Slf4j;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.result.MockMvcResultMatchers;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 構造化ログ、トレース相関、OTLP 属性、テナントと利用者の文脈の運用契約を検証する。
 *
 * <p>HTTP の受信の指標は {@link HttpServerMetricsContractTest} が検証する。
 *
 * <p>契約ごとに分けると、同じ Bean の注入と appender の準備を重ねるので、1 つの class にまとめる。
 */
@Slf4j
@ExtendWith(ReinstallLogAppenderExtension.class)
@SpringBootTest
@AutoConfigureMockMvc
@Import({SharedTestConfiguration.class, HarnessModule.class})
@ExtendWith(OutputCaptureExtension.class)
class ObservabilityContractTest {

  /** ログとトレースの、テナントの {@code public_id} の項目。 */
  private static final AttributeKey<String> TENANT_ID = AttributeKey.stringKey("tenant.id");

  /** ログとトレースの、アプリの利用者の ID の項目。 */
  private static final AttributeKey<String> USER_ID = AttributeKey.stringKey("user.id");

  /** 401 と 403 のログの、応答の problem type の項目。 */
  private static final AttributeKey<String> PROBLEM_TYPE = AttributeKey.stringKey("problem.type");

  /** 401 と 403 のログの、応答の HTTP status の項目。 */
  private static final AttributeKey<Long> STATUS_CODE =
      AttributeKey.longKey("http.response.status_code");

  /** テナントの決まっている必要がある業務の API（テスト専用の harness の元帳）のパスの前半。 */
  private static final String LEDGERS_PATH = "/api/v1/ledgers/";

  /** HTTP の受信の span の、要求のパスの属性（OpenTelemetry の semantic conventions）。 */
  private static final String URL_PATH = "url.path";

  /** HTTP などと同じ tracing handler が登録された observation registry。 */
  @Autowired private ObservationRegistry observationRegistry;

  /** OTLP へ送る直前の LogRecord。 */
  @Autowired private CapturedLogRecords capturedLogRecords;

  /** 実際の Spring MVC と Security filter chain を通すクライアント。 */
  @Autowired private MockMvc mockMvc;

  /** 終えた span。 */
  @Autowired private CapturedSpans capturedSpans;

  @Test
  @DisplayName("span 内の JSON ログには trace ID と span ID が含まれる")
  void structuredLogContainsTraceAndSpanIdentifiers(final CapturedOutput output) {
    final AtomicReference<String> traceId = new AtomicReference<>();
    final AtomicReference<String> spanId = new AtomicReference<>();
    final String message = "observability correlation contract";

    Observation.createNotStarted("observability.contract", observationRegistry)
        .observe(() -> {
          traceId.set(MDC.get("traceId"));
          spanId.set(MDC.get("spanId"));
          log.info(message);
        });

    assertNotNull(traceId.get(), "active observation の trace ID が MDC に存在すること");
    assertNotNull(spanId.get(), "active observation の span ID が MDC に存在すること");
    assertTrue(
        output.getAll().lines().anyMatch(line -> line.startsWith("{") && line.contains(message)),
        "対象ログが一行 JSON で出力されること");
    assertTrue(output.getAll().contains(traceId.get()), "JSON ログに trace ID が含まれること");
    assertTrue(output.getAll().contains(spanId.get()), "JSON ログに span ID が含まれること");
  }

  @Test
  @DisplayName("SLF4J の key-value は OTLP の LogRecord 属性になる")
  // appender が key-value を属性にすることだけを確かめる。ledger.id は Collector の allowlist にないため、
  // 実際の出口では除かれる（docs/observability/conventions.md）。
  void keyValuePairsBecomeLogRecordAttributes() {
    final String event = "observability key-value contract";

    log.atInfo().addKeyValue("ledger.id", "ledger-1").log(event);

    final Attributes attributes = singleRecordAttributes(event);
    assertEquals(
        "ledger-1",
        attributes.get(AttributeKey.stringKey("ledger.id")),
        () -> event + ": " + attributes);
  }

  @Test
  @DisplayName("logger へ渡した例外は OTLP の LogRecord に exception 属性として載る")
  void exceptionBecomesLogRecordAttributes() {
    final String event = "observability exception contract";

    log.atError().setCause(new IllegalStateException("contract failure")).log(event);

    final Attributes attributes = singleRecordAttributes(event);
    assertEquals(
        IllegalStateException.class.getName(),
        attributes.get(AttributeKey.stringKey("exception.type")),
        () -> event + ": " + attributes);
    assertEquals(
        "contract failure",
        attributes.get(AttributeKey.stringKey("exception.message")),
        () -> event + ": " + attributes);
    final String stackTrace = attributes.get(AttributeKey.stringKey("exception.stacktrace"));
    assertTrue(
        stackTrace != null && stackTrace.contains("ObservabilityContractTest"),
        () -> event + ": " + attributes);
  }

  @Test
  @DisplayName("MDC の tenant.id と user.id は、コンソールの JSON の入れ子の項目と OTLP の LogRecord 属性の両方に出る")
  void tenantAndUserInMdcAppearInConsoleAndLogRecord(final CapturedOutput output) {
    final String event = "observability mdc contract";

    try (MDC.MDCCloseable ignoredTenant = MDC.putCloseable(TENANT_ID.getKey(), AppUsers.TENANT_ID);
        MDC.MDCCloseable ignoredUser = MDC.putCloseable(USER_ID.getKey(), AppUsers.USER_ID)) {
      log.info(event);
    }

    final Attributes attributes = singleRecordAttributes(event);
    assertEquals(AppUsers.TENANT_ID, attributes.get(TENANT_ID), () -> event + ": " + attributes);
    assertEquals(AppUsers.USER_ID, attributes.get(USER_ID), () -> event + ": " + attributes);
    final JsonNode line =
        JsonMapper.builder()
            .build()
            .readTree(
                output
                    .getAll()
                    .lines()
                    .filter(candidate -> candidate.startsWith("{") && candidate.contains(event))
                    .findFirst()
                    .orElseThrow(() -> new AssertionError(event + " の JSON の行")));
    assertEquals(AppUsers.TENANT_ID, line.at("/tenant/id").asString(), line::toString);
    assertEquals(AppUsers.USER_ID, line.at("/user/id").asString(), line::toString);
  }

  @Test
  @DisplayName("テナントを選んだ利用者の要求の中のログは tenant.id と user.id を持ち、要求の後の MDC に残らない")
  void requestLogCarriesTenantAndUser() throws Exception {
    final String ledgerId = UUID.randomUUID().toString();

    mockMvc
        .perform(
            MockMvcRequestBuilders.get("/api/v1/ledgers/{ledgerId}", ledgerId)
                .with(AppUsers.oidcLogin()))
        .andExpect(MockMvcResultMatchers.status().isNotFound());

    final Attributes attributes =
        capturedLogRecords.withBody("API business failure").stream()
            .map(LogRecordData::getAttributes)
            .filter(candidate ->
                String.valueOf(candidate.get(AttributeKey.stringKey("exception.message")))
                    .contains(ledgerId))
            .findFirst()
            .orElseThrow(
                () -> new AssertionError("ledgerId=" + ledgerId + " の API business failure"));
    assertEquals(AppUsers.TENANT_ID, attributes.get(TENANT_ID), attributes::toString);
    assertEquals(AppUsers.USER_ID, attributes.get(USER_ID), attributes::toString);
    assertNull(MDC.get(TENANT_ID.getKey()), "要求の後の MDC の tenant.id");
    assertNull(MDC.get(USER_ID.getKey()), "要求の後の MDC の user.id");
  }

  @Test
  @DisplayName("テナントを選んだ利用者の要求の受信の span は tenant.id と user.id を属性に持つ")
  void serverSpanCarriesTenantAndUser() throws Exception {
    final String ledgerId = UUID.randomUUID().toString();

    mockMvc
        .perform(
            MockMvcRequestBuilders.get("/api/v1/ledgers/{ledgerId}", ledgerId)
                .with(AppUsers.oidcLogin()))
        .andExpect(MockMvcResultMatchers.status().isNotFound());

    final List<SpanData> spans =
        capturedSpans.withAttribute(URL_PATH, LEDGERS_PATH + ledgerId).stream()
            .filter(span -> span.getKind() == SpanKind.SERVER)
            .toList();
    assertEquals(1, spans.size(), () -> "ledgerId=" + ledgerId + " の受信の span: " + spans);
    final Attributes attributes = spans.getFirst().getAttributes();
    assertEquals(AppUsers.TENANT_ID, attributes.get(TENANT_ID), attributes::toString);
    assertEquals(AppUsers.USER_ID, attributes.get(USER_ID), attributes::toString);
  }

  @Test
  @DisplayName("要求の trace は security filterchain の span を持たず、認可の span を持つ")
  void requestTraceHasNoFilterChainSpans() throws Exception {
    final String ledgerId = UUID.randomUUID().toString();

    mockMvc
        .perform(
            MockMvcRequestBuilders.get("/api/v1/ledgers/{ledgerId}", ledgerId)
                .with(AppUsers.oidcLogin()))
        .andExpect(MockMvcResultMatchers.status().isNotFound());

    final String traceId =
        capturedSpans.withAttribute(URL_PATH, LEDGERS_PATH + ledgerId).stream()
            .filter(span -> span.getKind() == SpanKind.SERVER)
            .findFirst()
            .orElseThrow(() -> new AssertionError("ledgerId=" + ledgerId + " の受信の span がない"))
            .getTraceId();
    final List<String> names =
        capturedSpans.all().stream()
            .filter(span -> traceId.equals(span.getTraceId()))
            .map(SpanData::getName)
            .toList();
    assertTrue(names.contains("authorize request"), () -> "認可の span がない: " + names);
    assertTrue(
        names.stream().noneMatch(name -> name.startsWith("security filterchain")),
        () -> "security filterchain の span がある: " + names);
  }

  @Test
  @DisplayName("ログとトレースの resource は、同じ service.instance.id を持つ")
  void logsAndTracesShareServiceInstanceId() {
    final String event = "observability instance contract";
    final AttributeKey<String> instanceId = AttributeKey.stringKey("service.instance.id");

    Observation.createNotStarted("observability.instance", observationRegistry)
        .lowCardinalityKeyValue("contract", event)
        .observe(() -> log.info(event));

    final List<SpanData> spans = capturedSpans.withAttribute("contract", event);
    assertEquals(1, spans.size(), () -> event + " の span: " + spans);
    final String fromLog =
        capturedLogRecords.withBody(event).getFirst().getResource().getAttribute(instanceId);
    assertNotNull(fromLog, "LogRecord の resource の service.instance.id");
    assertEquals(
        fromLog,
        spans.getFirst().getResource().getAttribute(instanceId),
        "span の resource の service.instance.id");
  }

  @Test
  @DisplayName(
      "認可が拒否した 403 のログは、about:blank の problem.type と user.id を持ち、拒否がテナントの束縛の外で記録されるので tenant.id を持たない")
  void authorizationDenialLogCarriesUserWithoutTenant() throws Exception {
    final String path = "/api/v1/current-tenant/members/" + UUID.randomUUID();

    mockMvc
        .perform(MockMvcRequestBuilders.get(path).with(AppUsers.oidcLogin()))
        .andExpect(MockMvcResultMatchers.status().isForbidden());

    assertDenialLogCarriesTypeAndUserAndLeavesNoMdc(path, "about:blank");
  }

  @Test
  @DisplayName("テナントを選ぶ前の利用者の拒否のログは、その problem.type と user.id を持ち、tenant.id を持たない")
  void tenantNotSelectedLogCarriesUserWithoutTenant() throws Exception {
    final String path = LEDGERS_PATH + UUID.randomUUID();
    final OidcUser user = AppUsers.oidcUser();

    mockMvc
        .perform(
            MockMvcRequestBuilders.get(path)
                .with(
                    SecurityMockMvcRequestPostProcessors.authentication(
                        new OAuth2AuthenticationToken(user, user.getAuthorities(), "web"))))
        .andExpect(MockMvcResultMatchers.status().isForbidden())
        .andExpect(MockMvcResultMatchers.jsonPath("$.type").value("/problems/tenant-not-selected"));

    assertDenialLogCarriesTypeAndUserAndLeavesNoMdc(path, "/problems/tenant-not-selected");
  }

  @Test
  @DisplayName(
      "画面が申告したテナントと選んだテナントの食い違いの拒否のログは、その problem.type と user.id を持ち、拒否が束縛の前なので tenant.id を持たない")
  void tenantMismatchLogCarriesUserWithoutTenant() throws Exception {
    final String path = LEDGERS_PATH + UUID.randomUUID();

    mockMvc
        .perform(
            MockMvcRequestBuilders.get(path)
                .header(TenantMismatchException.HEADER, UUID.randomUUID().toString())
                .with(AppUsers.oidcLogin()))
        .andExpect(MockMvcResultMatchers.status().isForbidden())
        .andExpect(MockMvcResultMatchers.jsonPath("$.type").value("/problems/tenant-mismatch"));

    assertDenialLogCarriesTypeAndUserAndLeavesNoMdc(path, "/problems/tenant-mismatch");
  }

  @Test
  @DisplayName("CSRF の検証の失敗のログは、その problem.type と user.id を持ち、tenant.id を持たない")
  void csrfFailureLogCarriesUserWithoutTenant() throws Exception {
    final String path = LEDGERS_PATH + UUID.randomUUID();

    mockMvc
        .perform(MockMvcRequestBuilders.post(path).with(AppUsers.oidcLogin()))
        .andExpect(MockMvcResultMatchers.status().isForbidden())
        .andExpect(MockMvcResultMatchers.jsonPath("$.type").value("/problems/csrf-token-invalid"));

    assertDenialLogCarriesTypeAndUserAndLeavesNoMdc(path, "/problems/csrf-token-invalid");
  }

  @Test
  @DisplayName("別のオリジンからの更新の拒否のログは、その problem.type と user.id を持ち、tenant.id を持たない")
  void crossOriginRejectionLogCarriesUserWithoutTenant() throws Exception {
    final String path = LEDGERS_PATH + UUID.randomUUID();

    mockMvc
        .perform(
            MockMvcRequestBuilders.post(path)
                .with(AppUsers.oidcLogin())
                .with(SecurityMockMvcRequestPostProcessors.csrf())
                .header(HttpHeaders.ORIGIN, "https://evil.localhost"))
        .andExpect(MockMvcResultMatchers.status().isForbidden())
        .andExpect(
            MockMvcResultMatchers.jsonPath("$.type")
                .value("/problems/cross-origin-request-rejected"));

    assertDenialLogCarriesTypeAndUserAndLeavesNoMdc(
        path, "/problems/cross-origin-request-rejected");
  }

  @Test
  @DisplayName(
      "認証していない要求の 401 のログは、API authentication required の event 名で about:blank の problem.type を持ち、user.id も tenant.id も持たない")
  void unauthenticatedLogCarriesNeitherUserNorTenant() throws Exception {
    final String path = LEDGERS_PATH + UUID.randomUUID();

    mockMvc
        .perform(MockMvcRequestBuilders.get(path))
        .andExpect(MockMvcResultMatchers.status().isUnauthorized());

    final Attributes attributes = requestLogAttributes(path, "API authentication required");
    assertEquals(401L, attributes.get(STATUS_CODE), attributes::toString);
    assertEquals("about:blank", attributes.get(PROBLEM_TYPE), attributes::toString);
    assertNull(attributes.get(USER_ID), attributes::toString);
    assertNull(attributes.get(TENANT_ID), attributes::toString);
  }

  /**
   * 拒否のログが API access denied の event 名で、403 の status、応答と同じ type、user.id を持ち、tenant.id を持たず、MDC
   * を残さないことを確かめる。
   */
  private void assertDenialLogCarriesTypeAndUserAndLeavesNoMdc(
      final String path, final String problemType) {
    final Attributes attributes = requestLogAttributes(path, "API access denied");
    assertEquals(403L, attributes.get(STATUS_CODE), attributes::toString);
    assertEquals(problemType, attributes.get(PROBLEM_TYPE), attributes::toString);
    assertEquals(AppUsers.USER_ID, attributes.get(USER_ID), attributes::toString);
    assertNull(attributes.get(TENANT_ID), attributes::toString);
    assertNull(MDC.get(USER_ID.getKey()), "要求の後の MDC の user.id");
  }

  /**
   * {@code path} の要求の受信の span と同じ trace の、{@code ApiExceptionHandler} の INFO の {@code event}
   * のログの属性を返す。
   *
   * <p>ほかの 4xx と分けて数えられるよう、同じ要求が API client error を残さないことも確かめる。
   */
  private Attributes requestLogAttributes(final String path, final String event) {
    final List<String> traceIds =
        capturedSpans.withAttribute(URL_PATH, path).stream()
            .filter(span -> span.getKind() == SpanKind.SERVER)
            .map(SpanData::getTraceId)
            .toList();
    assertEquals(1, traceIds.size(), () -> path + " の受信の span の trace: " + traceIds);
    final String traceId = traceIds.getFirst();
    final List<LogRecordData> records =
        capturedLogRecords.withBody(event).stream()
            .filter(record -> traceId.equals(record.getSpanContext().getTraceId()))
            .toList();
    assertEquals(1, records.size(), () -> path + " の " + event + ": " + records);
    assertEquals(Severity.INFO, records.getFirst().getSeverity(), () -> path + " の " + event);
    assertTrue(
        capturedLogRecords.withBody("API client error").stream()
            .noneMatch(record -> traceId.equals(record.getSpanContext().getTraceId())),
        () -> path + " の要求の API client error");
    return records.getFirst().getAttributes();
  }

  /** 本文が {@code event} のただ 1 つの LogRecord の属性。 */
  private Attributes singleRecordAttributes(final String event) {
    final List<LogRecordData> records = capturedLogRecords.withBody(event);
    assertEquals(1, records.size(), () -> "body=" + event + " の LogRecord 件数");
    return records.getFirst().getAttributes();
  }
}

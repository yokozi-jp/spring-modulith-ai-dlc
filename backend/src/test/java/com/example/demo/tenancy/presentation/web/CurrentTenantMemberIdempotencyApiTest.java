package com.example.demo.tenancy.presentation.web;

import static com.example.demo.jooq.tenancy.Tables.T_IDEMPOTENCY_KEY;
import static com.example.demo.testkit.AppUsers.inTenant;
import static com.example.demo.testkit.AppUsers.selectedTenant;
import static com.example.demo.testkit.IdempotencyKeys.expectIdempotencyProblem;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.demo.shared.concurrency.ExpectedLockNo;
import com.example.demo.shared.idempotency.IdempotencyKey;
import com.example.demo.shared.persistence.TestCommonColumns;
import com.example.demo.shared.tenancy.TenantContext;
import com.example.demo.shared.tenancy.TenantId;
import com.example.demo.tenancy.TestTenancy;
import com.example.demo.tenancy.application.ChangeMemberRoleCommand;
import com.example.demo.tenancy.application.ChangeMemberRoleCommandHandler;
import com.example.demo.testkit.AppUsers;
import com.example.demo.testkit.AsModule;
import com.example.demo.testkit.CapturedLogRecords;
import com.example.demo.testkit.CleanGeneratedTablesExtension;
import com.example.demo.testkit.IdempotencyKeys;
import com.example.demo.testkit.ReinstallLogAppenderExtension;
import com.example.demo.testkit.SharedTestConfiguration;
import io.micrometer.observation.ObservationRegistry;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.sdk.logs.data.LogRecordData;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.jooq.DSLContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.web.servlet.result.JsonPathResultMatchers;

/**
 * 選んだテナントの所属の更新の API が、Idempotency-Key の再送に 1 回目と同じ応答を返し、別の入力に使ったキーを 400 にすることを HTTP
 * の形で確かめる（ADR-126）。キーのヘッダーの検査、同じキーの同時の要求、期限を過ぎたキーの取り直しも、この API で確かめる。
 *
 * <p>{@code tenancy} のキーの表は RLS の外にあるので、別のテナントの同じキーに当たらないことも確かめる。CurrentTenantMemberApiTest
 * と同じ構成にして、Spring のコンテキストを共有する。
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(SharedTestConfiguration.class)
@ExtendWith({ReinstallLogAppenderExtension.class, CleanGeneratedTablesExtension.class})
class CurrentTenantMemberIdempotencyApiTest {

  /** 選んだテナントの所属の API。 */
  private static final String MEMBERS = "/api/v1/current-tenant/members";

  /** 同じキーの要求の終わりを待つ上限（DB_LOCK_TIMEOUT_MS）より十分に長い、テストの待ちの上限。 */
  private static final Duration WAIT = Duration.ofSeconds(10);

  /** 実際の Spring MVC と Security filter chain を通すクライアント。 */
  @Autowired private MockMvc mockMvc;

  /** 所属の行を書く jOOQ のコンテキスト。 */
  @Autowired private DSLContext dsl;

  /** 1 つ目の要求として、トランザクションを開いたまま止める役割の変更の CommandHandler。 */
  @Autowired private ChangeMemberRoleCommandHandler changeMemberRole;

  /** 共通カラムの trace ID を作る observation registry。 */
  @Autowired private ObservationRegistry observationRegistry;

  /** API が出したログ。 */
  @Autowired private CapturedLogRecords capturedLogRecords;

  /** 1 つ目の要求のトランザクションの、DB のバックエンドのプロセス ID。 */
  private final AtomicInteger holderPid = new AtomicInteger();

  /** 同じキーの 2 つの要求を並行に送るスレッド。 */
  private final ExecutorService executor = Executors.newFixedThreadPool(2);

  /** 1 つ目の要求のトランザクションを開いたまま止める latch。 */
  private final CountDownLatch release = new CountDownLatch(1);

  /** テストの管理者が選ぶテナント。 */
  private String tenant;

  /** 同じテナントの MEMBER の利用者。 */
  private String member;

  @BeforeEach
  void registerTenantWithMember() {
    tenant = UUID.randomUUID().toString();
    member = UUID.randomUUID().toString();
    TestTenancy.member(dsl, member, UUID.fromString(tenant), "MEMBER");
  }

  @AfterEach
  void stopThreads() {
    release.countDown();
    executor.shutdownNow();
  }

  @Test
  @DisplayName("役割を変えた後に同じキーと同じ本文で再送すると、409 でなく 204 を返し、役割の変更は 1 回だけ動く")
  void changeRoleReplayReturnsNoContent() throws Exception {
    final RequestPostProcessor key = IdempotencyKeys.header(IdempotencyKeys.next());

    changeRole(tenant, member, "ADMIN", 1, key).andExpect(status().isNoContent());
    changeRole(tenant, member, "ADMIN", 1, key).andExpect(status().isNoContent());

    listMembers(tenant)
        .andExpect(jsonPath("$.lockNo").value(2))
        .andExpect(roleOf(member).value("ADMIN"));
  }

  @Test
  @DisplayName("所属を外した後に同じキーで再送すると、409 でなく 204 を返し、取り外しは 1 回だけ動く")
  void removeReplayReturnsNoContent() throws Exception {
    final RequestPostProcessor key = IdempotencyKeys.header(IdempotencyKeys.next());

    remove(tenant, member, 1, key).andExpect(status().isNoContent());
    remove(tenant, member, 1, key).andExpect(status().isNoContent());

    listMembers(tenant)
        .andExpect(jsonPath("$.lockNo").value(2))
        .andExpect(jsonPath("$.items.length()").value(1));
  }

  @Test
  @DisplayName("役割の変更に使ったキーで、本文の違う変更か所属の取り外しを送ると、ペイロードの不一致の 400 を返し、所属を変えない")
  void differentPayloadReturnsBadRequest() throws Exception {
    final RequestPostProcessor key = IdempotencyKeys.header(IdempotencyKeys.next());
    changeRole(tenant, member, "ADMIN", 1, key).andExpect(status().isNoContent());

    expectIdempotencyProblem(
        changeRole(tenant, member, "MEMBER", 2, key), 400, "idempotency-key-payload-mismatch");
    expectIdempotencyProblem(
        remove(tenant, member, 2, key), 400, "idempotency-key-payload-mismatch");

    listMembers(tenant)
        .andExpect(jsonPath("$.lockNo").value(2))
        .andExpect(roleOf(member).value("ADMIN"));
  }

  @Test
  @DisplayName("同じ利用者が 2 つのテナントで同じキーと同じ利用者の取り外しを送ると、それぞれのテナントで 1 回ずつ動き、互いの記録を返さない")
  void tenantsDoNotShareKeysWithoutRowLevelSecurity() throws Exception {
    // tenancy のキーの表は RLS の外にあるので、キーの表の文が書くテナントだけで分かれる（ADR-126）。
    final String otherTenant = UUID.randomUUID().toString();
    TestTenancy.member(dsl, member, UUID.fromString(otherTenant), "MEMBER");
    final RequestPostProcessor key = IdempotencyKeys.header(IdempotencyKeys.next());

    remove(tenant, member, 1, key).andExpect(status().isNoContent());
    remove(otherTenant, member, 1, key).andExpect(status().isNoContent());
    remove(tenant, member, 1, key).andExpect(status().isNoContent());
    remove(otherTenant, member, 1, key).andExpect(status().isNoContent());

    for (final String removed : new String[] {tenant, otherTenant}) {
      listMembers(removed)
          .andExpect(jsonPath("$.lockNo").value(2))
          .andExpect(jsonPath("$.items.length()").value(1));
    }
  }

  @Test
  @DisplayName("Idempotency-Key のない更新は、本文の検証より先にキーなしの 400 を返し、所属を変えない")
  void missingKeyReturnsBadRequest() throws Exception {
    // 本文は検証で 400 になる空の JSON にし、キーの検査が先に動くことを確かめる。
    expectIdempotencyProblem(
        mockMvc.perform(
            asAdmin(put(MEMBERS + "/" + member), tenant)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}")),
        400,
        "idempotency-key-missing");
    expectIdempotencyProblem(
        mockMvc.perform(asAdmin(delete(MEMBERS + "/" + member), tenant).param("lockNo", "1")),
        400,
        "idempotency-key-missing");

    listMembers(tenant)
        .andExpect(jsonPath("$.lockNo").value(1))
        .andExpect(roleOf(member).value("MEMBER"));
  }

  @ParameterizedTest(name = "{0}")
  @ValueSource(
      strings = {
        "8e03978e-40d5-43e8-bc93-6894a57f9324",
        "\"not-a-uuid\"",
        "\"1-1-1-1-1\"",
        "\"8e03978e-40d5-43e8-bc93-6894a57f9324\", \"8e03978e-40d5-43e8-bc93-6894a57f9325\""
      })
  @DisplayName("引用符で囲んだ UUID でない Idempotency-Key は、形式の誤りの 400 を返し、所属を変えない")
  void malformedKeyReturnsBadRequest(final String value) throws Exception {
    expectIdempotencyProblem(
        changeRole(
            tenant,
            member,
            "ADMIN",
            1,
            request -> {
              request.addHeader(IdempotencyKey.HEADER, value);
              return request;
            }),
        400,
        "idempotency-key-invalid");

    listMembers(tenant).andExpect(roleOf(member).value("MEMBER"));
  }

  @Test
  @DisplayName("Idempotency-Key のヘッダーが 2 行あれば、値が同じでも形式の誤りの 400 を返し、所属を変えない")
  void repeatedKeyHeaderReturnsBadRequest() throws Exception {
    final IdempotencyKey key = IdempotencyKeys.next();

    expectIdempotencyProblem(
        mockMvc.perform(
            asAdmin(put(MEMBERS + "/" + member), tenant)
                .with(IdempotencyKeys.header(key))
                .with(IdempotencyKeys.header(key))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"role\":\"ADMIN\",\"lockNo\":1}")),
        400,
        "idempotency-key-invalid");

    listMembers(tenant).andExpect(roleOf(member).value("MEMBER"));
  }

  @Test
  @DisplayName("ある利用者の役割の変更に使ったキーで、パスの利用者だけが違う変更を送ると、ペイロードの不一致の 400 を返し、その利用者を変えない")
  void sameKeyForAnotherUserReturnsBadRequest() throws Exception {
    final String other = UUID.randomUUID().toString();
    TestTenancy.member(dsl, other, UUID.fromString(tenant), "MEMBER");
    final RequestPostProcessor key = IdempotencyKeys.header(IdempotencyKeys.next());
    changeRole(tenant, member, "ADMIN", 1, key).andExpect(status().isNoContent());

    expectIdempotencyProblem(
        changeRole(tenant, other, "ADMIN", 2, key), 400, "idempotency-key-payload-mismatch");

    listMembers(tenant).andExpect(roleOf(other).value("MEMBER"));
  }

  @Test
  @DisplayName("同じキーの 2 つ目の要求は 1 つ目の終わりを待ち、1 つ目と同じ 204 を返して、役割の変更は 1 回だけ動く")
  void concurrentRequestWaitsAndReplays() throws Exception {
    final IdempotencyKey key = IdempotencyKeys.next();
    final Future<?> first = holdChangeRole(key);

    final Future<MvcResult> second = executor.submit(() -> changeRoleAsHeldAdmin(key).andReturn());
    awaitSecondWaitsForFirst(key);
    release.countDown();
    first.get(WAIT.toSeconds(), TimeUnit.SECONDS);

    assertThat(second.get(WAIT.toSeconds(), TimeUnit.SECONDS).getResponse().getStatus())
        .as("key=%s の 2 つ目の要求", key.value())
        .isEqualTo(204);
    listMembers(tenant).andExpect(jsonPath("$.lockNo").value(2));
  }

  @Test
  @DisplayName("期限切れの行を同じキーの 2 つの要求が取り直すと、2 つ目は 1 つ目を待って同じ 204 を返し、役割の変更は 1 回だけ動く")
  void concurrentTakeoverOfExpiredKeyRunsOnce() throws Exception {
    final IdempotencyKey key = IdempotencyKeys.next();
    insertExpiredKey(key);
    final Future<?> first = holdChangeRole(key);

    final Future<MvcResult> second = executor.submit(() -> changeRoleAsHeldAdmin(key).andReturn());
    awaitSecondWaitsForFirst(key);
    release.countDown();
    first.get(WAIT.toSeconds(), TimeUnit.SECONDS);

    // 2 つ目も業務を動かしていれば、版の 1 は古いので 204 でなく 409 になる。
    assertThat(second.get(WAIT.toSeconds(), TimeUnit.SECONDS).getResponse().getStatus())
        .as("key=%s の 2 つ目の要求", key.value())
        .isEqualTo(204);
    listMembers(tenant).andExpect(jsonPath("$.lockNo").value(2));
  }

  @Test
  @DisplayName("同じキーの 1 つ目の要求が lock_timeout より長く続くと、2 つ目は Retry-After 付きの処理中の 409 を返す")
  void concurrentRequestTimesOutAsInProgress() throws Exception {
    final IdempotencyKey key = IdempotencyKeys.next();
    final Future<?> first = holdChangeRole(key);

    expectIdempotencyProblem(changeRoleAsHeldAdmin(key), 409, "idempotency-key-in-progress")
        .andExpect(header().string(HttpHeaders.RETRY_AFTER, "1"));
    final LogRecordData logged = capturedLogRecords.withBody("API conflict").getLast();
    assertThat(logged.getAttributes().get(AttributeKey.stringKey("problem.type")))
        .as("処理中の 409 のログの problem.type")
        .isEqualTo("/problems/idempotency-key-in-progress");
    assertThat(logged.getAttributes().get(AttributeKey.stringKey("conflict.kind")))
        .as("処理中の 409 のログの conflict.kind")
        .isEqualTo("idempotency_in_progress");
    release.countDown();
    first.get(WAIT.toSeconds(), TimeUnit.SECONDS);

    changeRoleAsHeldAdmin(key).andExpect(status().isNoContent());
    listMembers(tenant).andExpect(jsonPath("$.lockNo").value(2));
  }

  /**
   * 1 つ目の要求として、テストの利用者とテナントで役割の変更を処理し、commit の前で {@link #release} を待つ。
   *
   * <p>本番の要求と同じく、tenancy のロールのトランザクションで CommandHandler を呼ぶ。処理を終えるまで戻らない。
   */
  private Future<?> holdChangeRole(final IdempotencyKey key) throws Exception {
    TestTenancy.member(dsl, AppUsers.USER_ID, UUID.fromString(tenant), "ADMIN");
    final TenantId tenantId = new TenantId(UUID.fromString(tenant));
    final CountDownLatch handled = new CountDownLatch(1);
    final Future<?> first =
        executor.submit(() ->
            TenantContext.call(
                tenantId,
                () ->
                    AppUsers.signedInAndObserved(
                        observationRegistry,
                        () ->
                            AsModule.call(
                                dsl,
                                "tenancy",
                                tenantId,
                                tx -> {
                                  holderPid.set(
                                      tx.fetchSingle("select pg_backend_pid()")
                                          .get(0, Integer.class));
                                  changeMemberRole.handle(
                                      new ChangeMemberRoleCommand(
                                          member, "ADMIN", new ExpectedLockNo(1), key));
                                  handled.countDown();
                                  return awaitRelease();
                                }))));
    assertThat(handled.await(WAIT.toSeconds(), TimeUnit.SECONDS))
        .as("key=%s の 1 つ目の要求の処理", key.value())
        .isTrue();
    return first;
  }

  /**
   * {@link #holdChangeRole} が所属させた管理者として、同じ役割の変更を送る。
   *
   * <p>所属を書き足す {@code inTenant} を使わない。書き足すと、1 つ目の要求がロックしたテナントの行を待ち、キーの行を待つ前に止まるためである。
   */
  private ResultActions changeRoleAsHeldAdmin(final IdempotencyKey key) throws Exception {
    return mockMvc.perform(
        put(MEMBERS + "/" + member)
            .with(selectedTenant(tenant, "ADMIN"))
            .with(csrf())
            .with(IdempotencyKeys.header(key))
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"role\":\"ADMIN\",\"lockNo\":1}"));
  }

  private boolean awaitRelease() {
    try {
      return release.await(WAIT.toSeconds(), TimeUnit.SECONDS);
    } catch (final InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException(e);
    }
  }

  /** 2 つ目の要求が、1 つ目の要求のトランザクションの持つロックを待つまで待つ。 */
  private void awaitSecondWaitsForFirst(final IdempotencyKey key) {
    await("key=" + key.value() + " の 2 つ目の要求が 1 つ目の要求のロックを待つ")
        .atMost(WAIT)
        .pollInterval(Duration.ofMillis(10))
        .untilAsserted(() ->
            assertThat(
                    dsl.fetchSingle(
                            "select count(*)::int from pg_stat_activity"
                                + " where wait_event_type = 'Lock' and ? = any(pg_blocking_pids(pid))",
                            holderPid.get())
                        .get(0, Integer.class))
                .as("1 つ目の要求（pid=%s）のロックを待つ接続", holderPid.get())
                .isPositive());
  }

  /** テストの利用者とテナントに、期限を過ぎたキーの行を入れる。 */
  private void insertExpiredKey(final IdempotencyKey key) {
    final Instant expired = Instant.parse("2026-01-01T00:00:00.000001Z");
    AsModule.callWithoutTenant(
        dsl,
        "tenancy",
        tx ->
            TestCommonColumns.callAs(() ->
                tx.insertInto(T_IDEMPOTENCY_KEY)
                    .set(T_IDEMPOTENCY_KEY.TENANT_PUBLIC_ID, UUID.fromString(tenant))
                    .set(T_IDEMPOTENCY_KEY.USER_PUBLIC_ID, UUID.fromString(AppUsers.USER_ID))
                    .set(T_IDEMPOTENCY_KEY.IDEMPOTENCY_KEY, key.value())
                    .set(T_IDEMPOTENCY_KEY.PAYLOAD_HASH, new byte[] {1})
                    .set(T_IDEMPOTENCY_KEY.EXPIRES_AT, expired)
                    .set(TestCommonColumns.at(expired).forInsert(T_IDEMPOTENCY_KEY))
                    .execute()));
  }

  /** 一覧の items から、指定した利用者の役割を指す期待値。 */
  private static JsonPathResultMatchers roleOf(final String userId) {
    return jsonPath("$.items[?(@.userId == '" + userId + "')].role");
  }

  private ResultActions changeRole(
      final String tenantId,
      final String userId,
      final String role,
      final long lockNo,
      final RequestPostProcessor key)
      throws Exception {
    return mockMvc.perform(
        asAdmin(put(MEMBERS + "/" + userId), tenantId)
            .with(key)
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"role\":\"" + role + "\",\"lockNo\":" + lockNo + "}"));
  }

  private ResultActions remove(
      final String tenantId, final String userId, final long lockNo, final RequestPostProcessor key)
      throws Exception {
    return mockMvc.perform(
        asAdmin(delete(MEMBERS + "/" + userId), tenantId)
            .param("lockNo", String.valueOf(lockNo))
            .with(key));
  }

  /** 所属を書き足さずに、管理者として選んだテナントの所属を読む。 */
  private ResultActions listMembers(final String tenantId) throws Exception {
    return mockMvc
        .perform(get(MEMBERS).with(selectedTenant(tenantId, "ADMIN")))
        .andExpect(status().isOk());
  }

  /** テストの利用者をテナントの管理者にし、CSRF token を付けた、キーのない要求にする。 */
  private static MockHttpServletRequestBuilder asAdmin(
      final MockHttpServletRequestBuilder request, final String tenantId) {
    return request.with(inTenant(tenantId, "ADMIN")).with(csrf());
  }
}

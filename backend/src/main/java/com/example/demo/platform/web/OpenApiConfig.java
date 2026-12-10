package com.example.demo.platform.web;

import com.example.demo.shared.idempotency.IdempotencyKey;
import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.Operation;
import io.swagger.v3.oas.models.PathItem;
import io.swagger.v3.oas.models.headers.Header;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.media.ArraySchema;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.IntegerSchema;
import io.swagger.v3.oas.models.media.ObjectSchema;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.media.StringSchema;
import io.swagger.v3.oas.models.parameters.HeaderParameter;
import io.swagger.v3.oas.models.parameters.Parameter;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;
import java.math.BigDecimal;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.BiConsumer;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springdoc.core.utils.SpringDocUtils;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

/** OpenAPI 3.1 文書へ全 API が共有する schema と response、認証の securityScheme と既定の security を登録する。 */
// 全 API が共有する components の組み立てを 1 か所に置くため、schema ごとの小さなメソッドが増える。
@SuppressWarnings("PMD.TooManyMethods")
@Configuration(proxyBeanMethods = false)
public class OpenApiConfig {

  /**
   * 契約の版を手で管理する。
   *
   * <p>上げ方は docs/web-api/versioning.md に従い、アプリのリリース版と連動させない。
   */
  /* package */ static final String CONTRACT_VERSION = "3.0.0";

  /** 共通の Problem response を参照する接頭辞。 */
  private static final String PROBLEM_RESPONSE_REF = "#/components/responses/";

  /** components の schema を参照する接頭辞。 */
  private static final String SCHEMA_REF = "#/components/schemas/";

  /** 必須の Idempotency-Key ヘッダーを表す parameter の名前（ADR-126）。 */
  private static final String IDEMPOTENCY_KEY = "IdempotencyKey";

  /** 値が none の operation には Idempotency-Key を求めない、operation の拡張の名前。 */
  private static final String IDEMPOTENCY_KEY_EXTENSION = "x-idempotency-key";

  /** Idempotency-Key を求める HTTP メソッド。 */
  private static final Set<PathItem.HttpMethod> UNSAFE_METHODS =
      EnumSet.of(
          PathItem.HttpMethod.POST,
          PathItem.HttpMethod.PUT,
          PathItem.HttpMethod.PATCH,
          PathItem.HttpMethod.DELETE);

  /** 認証の Cookie セッションを表す securityScheme の名前。 */
  private static final String SESSION_COOKIE_SCHEME = "sessionCookie";

  /** RFC 9457 の共通 schema の名前。 */
  private static final String PROBLEM_DETAIL = "ProblemDetail";

  /** RFC 9457 の problem type のメンバーの名前。 */
  private static final String TYPE_PROPERTY = "type";

  // Controller の IdempotencyKey の引数は IdempotencyKeyConfig がヘッダーから作るので、引数から parameter を作らない。
  // 契約のヘッダーは commonParametersAndResponses が共通の components から付ける。
  static {
    SpringDocUtils.getConfig().addRequestWrapperToIgnore(IdempotencyKey.class);
  }

  /**
   * API の基本情報と RFC 9457 共通 components、認証の securityScheme と既定の security を定義する。
   *
   * @param sessionCookieName セッション Cookie の名前（{@code server.servlet.session.cookie.name}）
   */
  @Bean
  public OpenAPI openApi(
      @Value("${server.servlet.session.cookie.name}") final String sessionCookieName) {
    final Components components =
        new Components()
            .addSecuritySchemes(
                SESSION_COOKIE_SCHEME,
                new SecurityScheme()
                    .type(SecurityScheme.Type.APIKEY)
                    .in(SecurityScheme.In.COOKIE)
                    .name(sessionCookieName)
                    .description("ブラウザの Cookie セッション（ADR-007、ADR-059）"))
            .addParameters(IDEMPOTENCY_KEY, idempotencyKeyParameter())
            .addSchemas(PROBLEM_DETAIL, problemDetailSchema())
            .addSchemas("ValidationError", validationErrorSchema())
            .addSchemas("ValidationProblem", validationProblemSchema())
            .addResponses(
                "BadRequestProblem",
                problemResponse(
                    "要求の形式または入力値が正しくない。Idempotency-Key がないときの type は /problems/idempotency-key-missing、"
                        + "形式が正しくないときは /problems/idempotency-key-invalid、"
                        + "同じキーで内容の違う要求を送ったときは /problems/idempotency-key-payload-mismatch",
                    "ValidationProblem"))
            .addResponses(
                "UnauthorizedProblem",
                problemResponse("認証されていない", PROBLEM_DETAIL)
                    .addHeaderObject(
                        HttpHeaders.WWW_AUTHENTICATE,
                        new Header()
                            .required(true)
                            .description("認証の challenge。ブラウザの Cookie セッションを表す独自 scheme（ADR-059）")
                            .schema(new StringSchema().example("Session realm=\"demo\""))))
            .addResponses(
                "ForbiddenProblem",
                problemResponse(
                    "操作の権限がない。CSRF トークンの検証に失敗したときの type は /problems/csrf-token-invalid、"
                        + "別のオリジンからの更新を拒否したときの type は /problems/cross-origin-request-rejected、"
                        + "テナントを選ぶ前に業務の API を呼んだときの type は /problems/tenant-not-selected、"
                        + "画面が見ているテナントとして申告したテナントが、選んでいるテナントと違うときの type は /problems/tenant-mismatch",
                    PROBLEM_DETAIL))
            .addResponses("NotFoundProblem", problemResponse("対象のリソースが存在しない", PROBLEM_DETAIL))
            .addResponses(
                "ConflictProblem",
                problemResponse(
                        "ほかの要求と競合した。type は競合の種類ごとに異なり、ProblemDetail.type の x-extensible-enum に載る。"
                            + "同じ Idempotency-Key の要求を処理しているときの type は /problems/idempotency-key-in-progress で、Retry-After を付ける",
                        PROBLEM_DETAIL)
                    .addHeaderObject(
                        HttpHeaders.RETRY_AFTER,
                        new Header()
                            .description(
                                "同じキーで再試行するまで待つ秒数。type が /problems/idempotency-key-in-progress のときだけ付く")
                            .schema(new IntegerSchema().minimum(BigDecimal.ZERO).example(1))))
            .addResponses(
                "UnprocessableContentProblem",
                problemResponse(
                    "業務規則に反するため処理できない。type は理由ごとに異なり、ProblemDetail.type の x-extensible-enum に載る",
                    PROBLEM_DETAIL))
            .addResponses(
                "InternalServerErrorProblem", problemResponse("サーバーの内部エラー", PROBLEM_DETAIL));
    return new OpenAPI()
        .info(
            new Info()
                .title("Demo API")
                .description("Demo アプリケーションの HTTP API")
                .version(CONTRACT_VERSION))
        .servers(List.of(new Server().url("/").description("現在のオリジン")))
        .addSecurityItem(new SecurityRequirement().addList(SESSION_COOKIE_SCHEME))
        .components(components);
  }

  /**
   * Idempotency-Key を求める operation に必須のキーと 409 を付け、全 operation に共通の Problem response を付ける。
   *
   * <p>キーを求める operation の範囲は docs/web-api/openapi-annotations.md の「作成時のチェックリスト」に示す。
   * キーを先に付けるので、キーを求める operation には入力の 400 も付く。operation ごとに書いた同じ status の response は上書きしない。
   */
  @Bean
  public OpenApiCustomizer commonParametersAndResponses() {
    return openApi ->
        forEachOperation(
            openApi,
            (method, operation) -> {
              requireIdempotencyKey(method, operation);
              addCommonProblemResponses(operation);
            });
  }

  /**
   * Javadoc から作った summary と description を整える。
   *
   * <p>summary の前後の空白を除き、description から重複する summary と先頭の {@code <p>} を除く。
   */
  @Bean
  public OpenApiCustomizer trimJavadocSummaries() {
    return openApi -> forEachOperation(openApi, (method, operation) -> trimJavadoc(operation));
  }

  /** 文書の全 operation に、HTTP メソッドと一緒に処理を適用する。paths がなければ何もしない。 */
  private static void forEachOperation(
      final OpenAPI openApi, final BiConsumer<PathItem.HttpMethod, Operation> action) {
    final Map<String, PathItem> paths = openApi.getPaths();
    if (paths == null) {
      return;
    }
    for (final PathItem pathItem : paths.values()) {
      pathItem.readOperationsMap().forEach(action);
    }
  }

  /** 1 つの operation の Javadoc 由来の summary と description を整える。 */
  private static void trimJavadoc(final Operation operation) {
    final String summary = operation.getSummary();
    if (summary == null) {
      return;
    }
    final String trimmedSummary = summary.strip();
    operation.setSummary(trimmedSummary);

    final String description = operation.getDescription();
    if (description == null || !description.startsWith(trimmedSummary)) {
      return;
    }
    String details = description.substring(trimmedSummary.length()).stripLeading();
    if (details.startsWith("<p>")) {
      details = details.substring(3).stripLeading();
    }
    operation.setDescription(details);
  }

  /** Idempotency-Key を求める operation に、必須のキーと処理中の 409 を足す。 */
  private static void requireIdempotencyKey(
      final PathItem.HttpMethod method, final Operation operation) {
    final Map<String, Object> extensions = operation.getExtensions();
    if (!UNSAFE_METHODS.contains(method)
        || extensions != null && "none".equals(extensions.get(IDEMPOTENCY_KEY_EXTENSION))) {
      return;
    }
    operation.addParametersItem(new Parameter().$ref("#/components/parameters/" + IDEMPOTENCY_KEY));
    operation.getResponses().putIfAbsent("409", problemRef("ConflictProblem"));
  }

  /** 1 つの operation へ共通の Problem response を足す。 */
  private static void addCommonProblemResponses(final Operation operation) {
    final Map<String, ApiResponse> responses = operation.getResponses();
    final boolean hasInput =
        (operation.getParameters() != null && !operation.getParameters().isEmpty())
            || operation.getRequestBody() != null;
    if (hasInput) {
      responses.putIfAbsent("400", problemRef("BadRequestProblem"));
    }
    responses.putIfAbsent("401", problemRef("UnauthorizedProblem"));
    responses.putIfAbsent("403", problemRef("ForbiddenProblem"));
    responses.putIfAbsent("500", problemRef("InternalServerErrorProblem"));
  }

  /** components の共通 Problem response を参照する response を作る。 */
  private static ApiResponse problemRef(final String name) {
    return new ApiResponse().$ref(PROBLEM_RESPONSE_REF + name);
  }

  /** 利用者の操作ごとにクライアントが採番する Idempotency-Key の parameter を作る（ADR-126）。 */
  private static Parameter idempotencyKeyParameter() {
    return new HeaderParameter()
        .name(IdempotencyKey.HEADER)
        .required(true)
        .description(
            "利用者の操作ごとにクライアントが採番する冪等性キー（ADR-126）。"
                + "値は Structured Field の String（引用符付き）で、中身は UUID に限る"
                + "（draft-ietf-httpapi-idempotency-key-header-08）。"
                + "成功した要求のキーと結果は、受け付けてから "
                + IdempotencyKey.RETENTION.toHours()
                + " 時間保存し、その間に同じキーと同じ内容で再送すると 1 回目と同じ応答を返す。"
                + "期限を過ぎたキーは新しいキーとして扱う")
        .schema(
            new StringSchema()
                .pattern(
                    "^\"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\"$")
                .example("\"8e03978e-40d5-43e8-bc93-6894a57f9324\""));
  }

  /**
   * components の {@code ProblemDetail} の {@code type} の schema を返す。ほかの設定が type に拡張を足すために使う。
   *
   * @param openApi {@link #openApi} が作った文書
   */
  public static Schema<?> problemTypeSchema(final OpenAPI openApi) {
    final Schema<?> problemDetail =
        Objects.requireNonNull(
            openApi.getComponents().getSchemas().get(PROBLEM_DETAIL), PROBLEM_DETAIL);
    return Objects.requireNonNull(problemDetail.getProperties().get(TYPE_PROPERTY), TYPE_PROPERTY);
  }

  /** RFC 9457 の Problem Details の schema を作る。 */
  private static Schema<?> problemDetailSchema() {
    final ObjectSchema schema = new ObjectSchema();
    schema.setDescription("RFC 9457 の Problem Details");
    schema.setRequired(List.of(TYPE_PROPERTY, "title", "status"));
    schema.addProperty(
        TYPE_PROPERTY,
        new StringSchema()
            .format("uri-reference")
            .description(
                "Problem type の識別 URI。about:blank かパスを全部書いた相対 URI。"
                    + "x-extensible-enum に今の値を載せる。値は増えることがある")
            .example("about:blank"));
    schema.addProperty("title", new StringSchema().description("Problem type の短い説明"));
    schema.addProperty(
        "status", new IntegerSchema().format("int32").description("実際の HTTP status code"));
    schema.addProperty("detail", new StringSchema().description("この失敗に固有の、人が読むための説明"));
    schema.addProperty(
        "traceId",
        new StringSchema()
            .pattern("^[0-9a-f]{32}$")
            .description("問い合わせとログを結ぶ W3C Trace Context の trace ID。要求の span がないときは付かない")
            .example("4bf92f3577b34da6a3ce929d0e0e4736"));
    return schema;
  }

  /** 入力検証の誤り 1 件の schema を作る。 */
  private static Schema<?> validationErrorSchema() {
    final ObjectSchema schema = new ObjectSchema();
    schema.setDescription("入力検証の誤り");
    schema.setRequired(List.of("pointer", "detail"));
    schema.addProperty(
        "pointer",
        new StringSchema()
            .description("誤りのある入力の位置を示す RFC 6901 の JSON Pointer")
            .example("/items/0/name"));
    schema.addProperty(
        "detail", new StringSchema().description("利用者向けの誤りの説明。入力値を含まない").example("この項目は必須です。"));
    return schema;
  }

  /** 入力検証の誤りを errors に持つ Problem Details の schema を作る。 */
  private static Schema<?> validationProblemSchema() {
    final ObjectSchema extension = new ObjectSchema();
    extension.addProperty(
        TYPE_PROPERTY,
        new StringSchema()
            .format("uri-reference")
            .description(
                "入力検証エラーなら /problems/validation-error。"
                    + "Idempotency-Key の誤りなら /problems/idempotency-key- で始まる type。それ以外の 400 は about:blank")
            .example("/problems/validation-error"));
    extension.addProperty(
        "errors",
        new ArraySchema()
            .items(new Schema<>().$ref(SCHEMA_REF + "ValidationError"))
            .description("入力検証の誤り。type が /problems/validation-error のときだけ必ず含む"));
    // Schema#description と #allOf は raw type の Schema を返すので、メソッドチェーンにしない。
    final Schema<Object> problem = new Schema<>();
    problem.setDescription(
        "400 の Problem Details。"
            + "type が /problems/validation-error なら入力検証エラーで、errors に誤りのある入力の位置と説明を持つ");
    problem.setAllOf(List.of(new Schema<>().$ref(SCHEMA_REF + PROBLEM_DETAIL), extension));
    return problem;
  }

  /** application/problem+json で指定した schema を返す response を作る。 */
  private static ApiResponse problemResponse(final String description, final String schemaName) {
    final io.swagger.v3.oas.models.media.MediaType mediaType =
        new io.swagger.v3.oas.models.media.MediaType()
            .schema(new Schema<>().$ref(SCHEMA_REF + schemaName));
    return new ApiResponse()
        .description(description)
        .content(new Content().addMediaType(MediaType.APPLICATION_PROBLEM_JSON_VALUE, mediaType));
  }
}

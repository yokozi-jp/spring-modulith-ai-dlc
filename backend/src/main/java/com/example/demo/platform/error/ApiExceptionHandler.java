package com.example.demo.platform.error;

import com.example.demo.platform.web.LocaleSupport;
import com.example.demo.shared.concurrency.ConflictException;
import com.example.demo.shared.failure.BusinessRuleViolationException;
import com.example.demo.shared.failure.NotFoundException;
import com.example.demo.shared.idempotency.IdempotencyKeyException;
import com.example.demo.shared.security.CrossOriginRequestRejectedException;
import com.example.demo.shared.security.TenantMismatchException;
import com.example.demo.shared.security.TenantNotSelectedException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.ConstraintViolationException;
import java.net.URI;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import lombok.extern.slf4j.Slf4j;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;
import org.springframework.web.util.DisconnectedClientHelper;

/**
 * Spring MVC と Spring Security の例外と、業務上の失敗（shared.failure と shared.concurrency）と、Idempotency-Key
 * の誤り（shared.idempotency）を RFC 9457 Problem Details へ変換する。
 */
// 基底クラスの override と例外ごとの @ExceptionHandler は、1 つの advice に置く必要がある。
// 対応づける例外の型ごとに結合が増えるため、メソッドの数と結合の数の上限を外す。
@SuppressWarnings({"PMD.TooManyMethods", "PMD.CouplingBetweenObjects"})
@Slf4j
@RestControllerAdvice
public class ApiExceptionHandler extends ResponseEntityExceptionHandler {

  /** ログの属性名（OpenTelemetry の semantic conventions）。 */
  private static final String STATUS_CODE = "http.response.status_code";

  /** 409 の種類のログの属性名（version、lock、unique）。 */
  private static final String CONFLICT_KIND = "conflict.kind";

  /** 401、403、404、409、422 のログの属性名。応答の type と同じ値を入れる（ADR-127、ADR-136）。 */
  private static final String PROBLEM_TYPE = "problem.type";

  /** 認証と認可の失敗の status ごとのログの event 名。 */
  private static final Map<Integer, String> SECURITY_EVENTS =
      Map.of(
          HttpStatus.UNAUTHORIZED.value(), "API authentication required",
          HttpStatus.FORBIDDEN.value(), "API access denied");

  /** Problem Details の共通フィールドを生成する。 */
  private final ApiProblemDetails problemDetails;

  /** Problem Details の共通処理を受け取る。 */
  public ApiExceptionHandler(final ApiProblemDetails problemDetails) {
    super();
    this.problemDetails = problemDetails;
  }

  /** 未認証の API リクエストを 401 Problem Details へ変換する。 */
  @ExceptionHandler(AuthenticationException.class)
  /* package */ @Nullable ResponseEntity<Object> handleAuthenticationException(
      final AuthenticationException exception, final WebRequest request) {
    return problem(exception, HttpStatus.UNAUTHORIZED, request);
  }

  /** 権限が不足する API リクエストを 403 の about:blank に変換する。専用の type を持つ拒否は、その type の 403 に変換する。 */
  @ExceptionHandler(AccessDeniedException.class)
  /* package */ @Nullable ResponseEntity<Object> handleAccessDeniedException(
      final AccessDeniedException exception, final WebRequest request) {
    // Invalid と Missing の親にあたる CsrfException で受け、subtype が増えても専用の type にする。
    if (exception instanceof CsrfException) {
      return problem(exception, CommonProblem.CSRF_TOKEN_INVALID, request);
    }
    if (exception instanceof CrossOriginRequestRejectedException) {
      return problem(exception, CommonProblem.CROSS_ORIGIN_REQUEST_REJECTED, request);
    }
    if (exception instanceof TenantNotSelectedException) {
      return problem(exception, CommonProblem.TENANT_NOT_SELECTED, request);
    }
    if (exception instanceof TenantMismatchException) {
      return problem(exception, CommonProblem.TENANT_MISMATCH, request);
    }
    return problem(exception, HttpStatus.FORBIDDEN, request);
  }

  /** メソッド検証の違反を 400 にする。戻り値の違反は実装の不備なので 500 にする。 */
  @ExceptionHandler(ConstraintViolationException.class)
  /* package */ @Nullable ResponseEntity<Object> handleConstraintViolationException(
      final ConstraintViolationException exception, final WebRequest request) {
    if (ApiProblemDetails.hasReturnValueViolation(exception)) {
      return problem(exception, HttpStatus.INTERNAL_SERVER_ERROR, request);
    }
    return problem(
        exception,
        problemDetails.validationProblem(
            ApiProblemDetails.validationErrors(exception), resolveLocale(request)),
        request);
  }

  /** 競合を、種類ごとの type の 409 Problem Details へ変換する。例外のメッセージは応答に入れない。 */
  @ExceptionHandler(ConflictException.class)
  /* package */ @Nullable ResponseEntity<Object> handleConflictException(
      final ConflictException exception, final WebRequest request) {
    return problem(exception, CommonProblem.forConflict(exception.kind()), request);
  }

  /** Idempotency-Key の誤りを、理由ごとの type の 400 Problem Details へ変換する（ADR-126）。 */
  @ExceptionHandler(IdempotencyKeyException.class)
  /* package */ @Nullable ResponseEntity<Object> handleIdempotencyKeyException(
      final IdempotencyKeyException exception, final WebRequest request) {
    return problem(exception, CommonProblem.forIdempotencyKey(exception.reason()), request);
  }

  /** 見つからない集約や行を 404 Problem Details へ変換する。例外の内容は応答に入れない。 */
  @ExceptionHandler(NotFoundException.class)
  /* package */ @Nullable ResponseEntity<Object> handleNotFoundException(
      final NotFoundException exception, final WebRequest request) {
    return problem(exception, HttpStatus.NOT_FOUND, request);
  }

  /** 業務規則の違反を、理由ごとの type の 422 Problem Details へ変換する。例外のメッセージは応答に入れない。 */
  @ExceptionHandler(BusinessRuleViolationException.class)
  /* package */ @Nullable ResponseEntity<Object> handleBusinessRuleViolationException(
      final BusinessRuleViolationException exception, final WebRequest request) {
    return problem(
        exception,
        problemDetails.businessRuleViolationProblem(exception.reason(), resolveLocale(request)),
        request);
  }

  /** MVC 内の未処理例外を、実装詳細を含まない 500 Problem Details へ変換する。 */
  @ExceptionHandler(Exception.class)
  /* package */ @Nullable ResponseEntity<Object> handleUnexpectedException(
      final Exception exception, final WebRequest request) {
    return problem(exception, HttpStatus.INTERNAL_SERVER_ERROR, request);
  }

  /** 本文の検証エラーを、errors 拡張を持つ入力検証エラーの 400 にする。 */
  @Override
  protected @Nullable ResponseEntity<Object> handleMethodArgumentNotValid(
      final MethodArgumentNotValidException ex,
      final HttpHeaders headers,
      final HttpStatusCode status,
      final WebRequest request) {
    final Locale locale = resolveLocale(request);
    // framework の detail を公開しないよう、ex.getBody() を使わずに作る。
    final ProblemDetail body =
        problemDetails.validationProblem(
            problemDetails.validationErrors(ex.getBindingResult(), locale), locale);
    return handleExceptionInternal(ex, body, headers, status, request);
  }

  /** 引数の検証エラーを、errors 拡張を持つ入力検証エラーの 400 にする。 */
  @Override
  protected @Nullable ResponseEntity<Object> handleHandlerMethodValidationException(
      final HandlerMethodValidationException ex,
      final HttpHeaders headers,
      final HttpStatusCode status,
      final WebRequest request) {
    if (ex.isForReturnValue()) {
      // 戻り値の違反は基底クラスどおり 500 の about:blank にする。
      return super.handleHandlerMethodValidationException(ex, headers, status, request);
    }
    final Locale locale = resolveLocale(request);
    final ProblemDetail body =
        problemDetails.validationProblem(problemDetails.validationErrors(ex, locale), locale);
    return handleExceptionInternal(ex, body, headers, status, request);
  }

  /** 全ての例外が通る。ログを 1 か所で出し、コミット済みの応答では本文を書かない。 */
  @Override
  protected @Nullable ResponseEntity<Object> handleExceptionInternal(
      final Exception ex,
      final @Nullable Object body,
      final HttpHeaders headers,
      final HttpStatusCode statusCode,
      final WebRequest request) {
    if (isCommitted(request)) {
      // 切断かどうかは例外の型とメッセージからの推測なので、本文を書けないコミット後だけ使う。
      if (DisconnectedClientHelper.isClientDisconnectedException(ex)) {
        log.atDebug().log("API client disconnected");
      } else {
        logFailure(ex, statusCode, body);
      }
      // 基底クラスの WARN を重ねない。
      return null;
    }
    // コミット前は切断らしく見えても Problem Details を返す。
    // 外部との通信の "connection reset" を空の 200 にしないためである。
    // Tomcat はブラウザの切断で ClientAbortException を投げる前にレスポンスを中断済み（コミット済み）にするので、
    // 切断はコミット済みの分岐で DEBUG になり、ここへは来ない。
    logFailure(ex, statusCode, body);
    return super.handleExceptionInternal(ex, body, headers, statusCode, request);
  }

  @Override
  protected ResponseEntity<Object> createResponseEntity(
      final @Nullable Object body,
      final HttpHeaders headers,
      final HttpStatusCode status,
      final WebRequest request) {
    final Locale locale = resolveLocale(request);
    if (body instanceof ProblemDetail problem) {
      problemDetails.normalize(problem, status, locale);
    }
    return super.createResponseEntity(
        body, ApiProblemDetails.responseHeaders(headers, status, locale), status, request);
  }

  /** モジュールによらない problem で応答する。problem が {@code Retry-After} を持てば付ける。 */
  private @Nullable ResponseEntity<Object> problem(
      final Exception exception, final CommonProblem common, final WebRequest request) {
    final HttpHeaders headers = new HttpHeaders();
    common
        .retryAfter()
        .ifPresent(delay -> headers.set(HttpHeaders.RETRY_AFTER, Long.toString(delay.toSeconds())));
    return handleExceptionInternal(
        exception,
        problemDetails.problem(common, resolveLocale(request)),
        headers,
        common.status(),
        request);
  }

  private @Nullable ResponseEntity<Object> problem(
      final Exception exception, final HttpStatus status, final WebRequest request) {
    return problem(exception, ProblemDetail.forStatus(status), request);
  }

  /** 本文の status で応答する。 */
  private @Nullable ResponseEntity<Object> problem(
      final Exception exception, final ProblemDetail body, final WebRequest request) {
    return handleExceptionInternal(
        exception, body, new HttpHeaders(), HttpStatusCode.valueOf(body.getStatus()), request);
  }

  private static void logFailure(
      final Exception ex, final HttpStatusCode status, final @Nullable Object body) {
    final @Nullable String securityEvent = SECURITY_EVENTS.get(status.value());
    if (status.is5xxServerError()) {
      log.atError()
          .setCause(ex)
          .addKeyValue(STATUS_CODE, status.value())
          .log("Unhandled API exception");
    } else if (ex instanceof ConflictException conflict) {
      // クライアントが読み直して再送できる想定内の 4xx なので、ERROR にせず INFO で残す。
      // WARN 以上は起動時と Collector の障害用のロググループにも出るため使わない。
      // 例外は原因を持たないので、SQL と入力値は出ない。どの競合かは conflict.kind で区別する（ADR-062）。
      log.atInfo()
          .setCause(ex)
          .addKeyValue(STATUS_CODE, status.value())
          .addKeyValue(PROBLEM_TYPE, problemType(body))
          .addKeyValue(CONFLICT_KIND, conflict.kind().name().toLowerCase(Locale.ROOT))
          .log("API conflict");
    } else if (ex instanceof NotFoundException || ex instanceof BusinessRuleViolationException) {
      // 業務上の想定内の 4xx なので INFO で残す。対象を調べられるよう例外を付ける。
      log.atInfo()
          .setCause(ex)
          .addKeyValue(STATUS_CODE, status.value())
          .addKeyValue(PROBLEM_TYPE, problemType(body))
          .log("API business failure");
    } else if (ex instanceof MethodArgumentNotValidException
        || ex instanceof HandlerMethodValidationException
        || ex instanceof ConstraintViolationException) {
      log.atWarn().addKeyValue(STATUS_CODE, status.value()).log("API validation failed");
    } else if (securityEvent != null) {
      // 認証と認可の失敗だけを数えられるよう、例外の型でなく status で分け、どの経路の 401 と 403 も同じ event 名にする。
      // 403 の原因（CSRF の失敗、別のオリジンからの更新、テナントを選ぶ前など）を type で見分ける（ADR-136）。
      log.atInfo()
          .addKeyValue(STATUS_CODE, status.value())
          .addKeyValue(PROBLEM_TYPE, problemType(body))
          .log(securityEvent);
    } else {
      log.atInfo().addKeyValue(STATUS_CODE, status.value()).log("API client error");
    }
  }

  /** 本文の problem type を返す。本文が Problem Details でないか type がなければ about:blank にする。 */
  private static String problemType(final @Nullable Object body) {
    final @Nullable URI type = body instanceof ProblemDetail problem ? problem.getType() : null;
    return Objects.requireNonNullElse(type, ProblemTypes.ABOUT_BLANK).toString();
  }

  private static boolean isCommitted(final WebRequest request) {
    if (request instanceof ServletWebRequest servletWebRequest) {
      final @Nullable HttpServletResponse response = servletWebRequest.getResponse();
      return response != null && response.isCommitted();
    }
    return false;
  }

  private static Locale resolveLocale(final WebRequest request) {
    if (request instanceof ServletWebRequest servletWebRequest) {
      final HttpServletRequest servletRequest = servletWebRequest.getRequest();
      return LocaleSupport.resolve(servletRequest);
    }
    return LocaleSupport.defaultLocale();
  }
}

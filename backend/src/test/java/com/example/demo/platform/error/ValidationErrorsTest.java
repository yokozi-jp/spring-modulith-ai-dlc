package com.example.demo.platform.error;

import static org.junit.jupiter.api.Assertions.assertEquals;

import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.context.support.ResourceBundleMessageSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.validation.BindingResult;
import org.springframework.validation.beanvalidation.SpringValidatorAdapter;
import org.springframework.web.bind.ServletRequestDataBinder;
import org.springframework.web.bind.WebDataBinder;

/** 本文の束縛の誤りを、実際の messages で位置と文言にすることを検証する。 */
// Spring の束縛が public の getter と setter を要するため、Form の member は public にする。
@SuppressWarnings("PMD.PublicMemberInNonPublicType")
class ValidationErrorsTest {

  /** map の key を持つ本文。 */
  /* package */ record MapBody(Map<String, @NotBlank String> values) {}

  /** 整数の項目を持つフォーム。 */
  public static class Form {
    /** 年齢。 */
    private Integer age;

    public Integer getAge() {
      return age;
    }

    public void setAge(final Integer age) {
      this.age = age;
    }
  }

  private static ApiProblemDetails problemDetails() {
    final ResourceBundleMessageSource messages = new ResourceBundleMessageSource();
    messages.setBasename("messages");
    messages.setDefaultEncoding("UTF-8");
    messages.setFallbackToSystemLocale(false);
    return new ApiProblemDetails(messages);
  }

  @ParameterizedTest
  @CsvSource({"a.b, /values/a.b", "c/d, /values/c~1d", "plain, /values/plain"})
  @DisplayName("map の key に . があっても、Bean Validation の違反の位置を正しい JSON Pointer にする")
  void mapKeyKeepsDotInPointer(final String key, final String pointer) {
    final MapBody body = new MapBody(Map.of(key, ""));
    final WebDataBinder binder = new WebDataBinder(body, "body");
    try (ValidatorFactory factory = Validation.buildDefaultValidatorFactory()) {
      binder.setValidator(new SpringValidatorAdapter(factory.getValidator()));
      binder.validate();
    }

    final List<ApiProblemDetails.ValidationError> errors =
        problemDetails().validationErrors(binder.getBindingResult(), Locale.ENGLISH);

    assertEquals(
        List.of(pointer),
        errors.stream().map(ApiProblemDetails.ValidationError::pointer).toList(),
        "pointer");
  }

  @ParameterizedTest
  @CsvSource({"en, The value has an invalid type.", "ja, 値の型が正しくありません。"})
  @DisplayName("型の不一致の detail は、Java のクラス名と入力値を含まない固定の文言にする")
  void typeMismatchDetailIsFixedMessage(final String language, final String detail) {
    final MockHttpServletRequest request = new MockHttpServletRequest();
    request.addParameter("age", "abc");
    final ServletRequestDataBinder binder = new ServletRequestDataBinder(new Form(), "form");
    binder.bind(request);
    final BindingResult result = binder.getBindingResult();

    final List<ApiProblemDetails.ValidationError> errors =
        problemDetails().validationErrors(result, Locale.forLanguageTag(language));

    assertEquals(List.of(new ApiProblemDetails.ValidationError("/age", detail)), errors, "errors");
  }
}

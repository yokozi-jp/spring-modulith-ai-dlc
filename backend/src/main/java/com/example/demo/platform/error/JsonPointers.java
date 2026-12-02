package com.example.demo.platform.error;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.ElementKind;
import jakarta.validation.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.jspecify.annotations.Nullable;
import org.springframework.core.MethodParameter;
import org.springframework.validation.FieldError;
import org.springframework.validation.method.ParameterValidationResult;
import org.springframework.web.bind.annotation.RequestBody;

/** 入力検証の誤りの位置を RFC 6901 の JSON Pointer にする。 */
final class JsonPointers {

  /** Spring のプロパティパスの区切り（{@code .} と {@code [}）。 */
  private static final Pattern PROPERTY_PATH_SEPARATOR = Pattern.compile("[.\\[]");

  private JsonPointers() {}

  /**
   * 束縛の誤りの位置を、起点の下の JSON Pointer にする。
   *
   * <p>起点が本文の root で、誤りが Bean Validation の違反なら、違反の {@link Path} から作り、map の key の {@code .}
   * を分けない。メソッド検証の引数の node までは捨てる。それ以外は {@link #fromPropertyPath} を使う。
   */
  /* package */ static String fromFieldError(final String origin, final FieldError error) {
    if (!origin.isEmpty() || !error.contains(ConstraintViolation.class)) {
      return fromPropertyPath(origin, error.getField());
    }
    final List<Path.Node> nodes = new ArrayList<>();
    error.unwrap(ConstraintViolation.class).getPropertyPath().forEach(nodes::add);
    final int afterParameter =
        IntStream.range(0, nodes.size())
                .filter(i -> nodes.get(i).getKind() == ElementKind.PARAMETER)
                .max()
                .orElse(-1)
            + 1;
    return pointerOf(nodes.subList(afterParameter, nodes.size()));
  }

  /** Spring のプロパティパス（{@code items[0].code}）を、起点の下の JSON Pointer にする。 */
  /* package */ static String fromPropertyPath(final String origin, final String propertyPath) {
    // ponytail: map の key が . [ ] を含むと segment を誤って分ける。
    // Bean Validation の違反は fromFieldError が Path から作るので、残るのはメソッド検証の違反と型の不一致。
    return origin
        + PROPERTY_PATH_SEPARATOR
            .splitAsStream(propertyPath.replace("]", ""))
            .filter(segment -> !segment.isEmpty())
            .map(segment -> "/" + escape(segment))
            .collect(Collectors.joining());
  }

  /** メソッドの引数の起点。{@code @RequestBody} は本文の root、それ以外は {@code /<パラメータ名>}。 */
  /* package */ static String origin(final ParameterValidationResult result) {
    final MethodParameter parameter = result.getMethodParameter();
    // ponytail: @RequestParam("x") の別名は使わず Java のパラメータ名にするため、別名を付けるとずれる。
    // 別名を使うようになったら annotation の name を読む。
    final @Nullable String name = parameter.getParameterName();
    final String origin =
        parameter.hasParameterAnnotation(RequestBody.class) || name == null
            ? ""
            : "/" + escape(name);
    return origin + containerSegment(result.getContainerIndex(), result.getContainerKey());
  }

  /** Bean Validation の Path を JSON Pointer にする。メソッドと要素の node は名前を使わない。 */
  /* package */ static String fromPath(final Path path) {
    final List<Path.Node> nodes = new ArrayList<>();
    path.forEach(nodes::add);
    return pointerOf(nodes);
  }

  private static String pointerOf(final List<Path.Node> nodes) {
    final StringBuilder pointer = new StringBuilder();
    for (final Path.Node node : nodes) {
      if (node.isInIterable()) {
        pointer.append(containerSegment(node.getIndex(), node.getKey()));
      }
      final ElementKind kind = node.getKind();
      final @Nullable String name = node.getName();
      if ((kind == ElementKind.PARAMETER || kind == ElementKind.PROPERTY) && name != null) {
        pointer.append('/').append(escape(name));
      }
    }
    return pointer.toString();
  }

  /** 反復の中の位置の segment。index も key もなければ（Set の要素）空にする。 */
  private static String containerSegment(
      final @Nullable Integer index, final @Nullable Object key) {
    if (index != null) {
      return "/" + index;
    }
    return key == null ? "" : "/" + escape(key.toString());
  }

  /** RFC 6901 §3 の escape。~ を先に置き換える。 */
  private static String escape(final String segment) {
    return segment.replace("~", "~0").replace("/", "~1");
  }
}

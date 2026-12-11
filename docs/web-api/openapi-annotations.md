---
type: Convention
title: OpenAPIのアノテーションとJavadoc
description: springdocが生成するOpenAPI契約の説明をJavadocに書く方法、Controllerと要求と応答のrecordに付けるアノテーション（tag、operationId、個別のエラー応答、201と204、example）、検査するルールを定める規約。HTTP APIのControllerやDTOを作る、または変えるときに読む。
tags: [convention, web-api, openapi, springdoc, javadoc]
---

# OpenAPIのアノテーションとJavadoc

OpenAPI契約の説明はJavadocに書き、springdocがtherapi-runtime-javadoc経由で読む。
アノテーションは`@Tag(name, description)`、`@Operation(operationId)`、個別の`@ApiResponse`、`@Schema(example)`と、認証なしのoperationだけに付ける空の`@SecurityRequirements`、`Idempotency-Key`を求めないoperationだけに付ける`@Operation(extensions)`に限る。
401、403、500と入力のあるoperationの400は`OpenApiConfig`のcustomizerが付けるため、Controllerに書かない。
欠落は`task api-lint`のSpectralが失敗にし、springdocの出力の形は`OpenApiAnnotationConventionTest`が固定する。

決定の理由は[ADR-053](../adr/ADR-053-document-openapi-from-javadoc-with-minimal-annotations.md)を参照する。
契約を変えたあとの再生成と確認の手順は[APIを変更する](runbook-api-change.md)に示す。

## 説明文

- 説明はJavadocに書き、`@Operation(summary, description)`と`@Schema(description)`に書かない。
- summaryとdescriptionは日本語で書き、operationId、tag、スキーマ名は英語にする。
- ハンドラのJavadocは1行目をsummaryにし、詳細は`<p>`の後に書く。
  springdocは`<p>`で最初の文を切り、`。`では切らない。
- ハンドラの`@param`はparameterとrequestBodyの説明に、`@return`は成功応答の説明になる。
- recordのDTOは全componentに`@param`を書く。
  クラスのJavadocはschemaの説明に、`@param`はpropertyの説明になる。
- MarkdownのJavadoc（`///`）を使わない。
  therapiが読めず、説明が空になる。

`OpenApiConfig`は、springdocがdescriptionへ入れたsummaryの重複と先頭の`<p>`を除く。
生成されるdescriptionには`<p>`より後の詳細だけが入る。

## tagとoperationId

- Controllerのクラスに`@Tag(name, description)`を付け、tagの説明は`description`に書く。
  `@Tag`を明示すると、クラスのJavadocはtagの説明に使われない。
- tagの名前は業務機能のパッケージ名をkebab-caseにし（`tenancy`、`delivery-schedule`）、`-controller`で終わらせない。
- 1つのoperationにtagを1つだけ付ける。
- operationIdは`@Operation(operationId = "...")`で明示し、名前は[Web APIの方式とURLの設計](api-style.md#operationid)に従う。

## パラメータ

クエリパラメータは`@RequestParam`で項目ごとに受け、`@ParameterObject`と`@ModelAttribute`でまとめて受けない。
受け方は[クエリパラメータ](query-parameters.md#controllerでの受け方)に従う。

## component schemaの名前

swagger-coreはcomponent schemaをJavaの単純クラス名で識別するため、API全体のDTOで単純名を重複させない。
異なるDTOのネスト型に`Line`のような汎用名を再利用せず、`TenantMembersDetailsResponse`の入れ子の`TenantMemberResponse`のように役割を含む名前を付ける。
FQNやcustom resolverで衝突を回避せず、Javaの型名自体を一意にする。

## example

- 要求と応答のrecordの、文字列と数値のpropertyに`@Schema(example = "...")`を付ける。
- enum、boolean、ネストしたrecord（`$ref`）、object、配列のpropertyには付けない。
- recordのpropertyでは、`@Schema`を`example`だけに使い、`description`、`requiredMode`、`type`を書かない。
  必須と形式はBean Validationの制約（`@NotBlank`、`@Positive`）から生成される。
- 要求のprimitiveのpropertyと、応答の省かないpropertyに`@NotNull`を付け、`required`に出す。
  応答の`@NotNull`は検証されず、契約の記述にだけ使う。
  省くことのある応答のpropertyは`@Nullable`にし、`@NotNull`を付けない。
  primitiveへの`@NotNull`をError Proneの`NullablePrimitive`が警告するため、`backend/build.gradle`で無効にしている。
  このため、primitiveへの`@Nullable`の誤りはビルドで検出されない。
- `@NotBlank`や`@NotEmpty`と`@Size(max = N)`を組み合わせるときは、`@Size(min = 1, max = N)`と書く。
  springdocは`@Size`の`min`の既定値0を`minLength: 0`や`minItems: 0`として出し、実行時の検証より弱い契約になるためである。

## エラー応答

- 400、401、403、500は`OpenApiConfig`のcustomizerが付ける。
  401、403、500は全operationに、400はparameterかrequestBodyがあるoperationにだけ付く。
  `Idempotency-Key`を求めるoperationには、処理中の409も付く。
- 400の`BadRequestProblem`は`ValidationProblem`（`ProblemDetail`と、typeが`/problems/validation-error`のときの`errors`）を参照する。
- 404、409、422は、起きるoperationにだけ`@ApiResponse(responseCode, ref = "#/components/responses/<Name>Problem")`で書く。
  `<Name>`は`NotFound`、`Conflict`、`UnprocessableContent`のいずれかである。
- `springdoc.override-with-generic-response`は`false`であり、`ApiExceptionHandler`の応答は自動では付かない。
- `ProblemDetail`の`type`の`x-extensible-enum`は、`platform.error`の`ProblemDetailsConfig`が付ける。
  422の理由の値は、`FailureReason`を実装するenumから集まるため、operationごとに書かない（[ADR-127](../adr/ADR-127-derive-problem-types-from-failure-reasons.md)）。

ステータスコードの選び方は[HTTPステータスコードの選択](status-codes.md)に従う。

## 成功応答

ハンドラに`@ApiResponse`を1つでも書くと、springdocは成功応答を自動で足さない。
次の形で成功応答も書く。

- **200**：`@ApiResponse(responseCode = "200")`と書く。
  説明は`@return`から、schemaは戻り値の型から生成される。
- **201**：`ResponseEntity<Void>`を返し、`Location`ヘッダーを持つ`@ApiResponse(responseCode = "201", headers = @Header(...))`を書く。
- **204**：`ResponseEntity<Void>`を返し、`@ApiResponse(responseCode = "204")`を書く。

この形では`200`が残らない。
成功の応答にも`@ResponseStatus`を付けない（ArchUnitの`httpErrorsAreMappedOnlyInPlatformError`が拒否する）。
`@ApiResponse`を書かないハンドラには、springdocが200を付ける。

## 例

選んだテナントの所属のControllerの例を示す（`backend/src/main/java/com/example/demo/tenancy/presentation/web/CurrentTenantMemberController.java`。
依存、メソッドの本体、`page`と`limit`の引数のアノテーションは省く。
引数の受け方は[クエリパラメータ](query-parameters.md#controllerでの受け方)にある）。

```java
/**
 * セッションで選んだテナントの所属の HTTP API。テナントの管理者だけが呼べる。
 *
 * <p>対象のテナントは、リクエストの値ではなく、セッションで選んだテナントから取る。管理者のロールの判定は {@code TenantSecurityCustomizer} が行う。
 */
@RestController
@RequestMapping(path = TenancyPaths.CURRENT_TENANT_MEMBERS, version = "1")
@Tag(name = "tenancy", description = "テナントと所属の API")
class CurrentTenantMemberController {

  /**
   * 選んだテナントに所属している利用者の一覧を、ページに分けて返す。
   *
   * <p>所属した順に items で包み、全件の数を totalItems で返す。lockNo は変更の操作で送り返す。管理者以外には 403 を返す。
   *
   * @param request {@code Link} の URL を作る元の要求
   * @param page 読むページの番号。1 から数える。最後のページより後ろは、空の items を返す
   * @param limit 1 ページの件数
   * @return 所属の一覧の 1 ページ
   */
  @Operation(operationId = "listTenantMembers")
  @ApiResponse(responseCode = "200", headers = @Header(name = HttpHeaders.LINK, schema = @Schema(type = "string")))
  @GetMapping
  /* package */ ResponseEntity<TenantMembersDetailsResponse> search(
      final HttpServletRequest request, final int page, final int limit) {
    // TenancyQueries を呼び、PageLinks.header(...) の値を Link ヘッダーに付けて返す。
  }

  /**
   * 所属している利用者の役割を変える。
   *
   * <p>変更は、その利用者の次のリクエストから効く。管理者以外には 403、最後の管理者を下げると 422 を返す。
   *
   * @param userId 役割を変える利用者の ID
   * @param idempotencyKey 役割の変更の操作ごとにクライアントが採番したキー
   * @param request 新しい役割と、画面が読んだテナントのロック番号
   * @return 本文のない 204 の応答
   */
  @Operation(operationId = "changeTenantMemberRole")
  @ApiResponse(responseCode = "204")
  @ApiResponse(responseCode = "404", ref = "#/components/responses/NotFoundProblem")
  @ApiResponse(responseCode = "409", ref = "#/components/responses/ConflictProblem")
  @ApiResponse(responseCode = "422", ref = "#/components/responses/UnprocessableContentProblem")
  @PutMapping("/{userId}")
  /* package */ ResponseEntity<Void> changeRole(
      @PathVariable final UUID userId,
      final IdempotencyKey idempotencyKey,
      @Valid @RequestBody final ChangeMemberRoleRequest request) {
    // CommandHandler を呼び、ResponseEntity.noContent().build() を返す。
  }
}
```

作成の操作は、`@ApiResponse(responseCode = "201", headers = @Header(name = "Location", ...))` で `Location` の説明を書く。

要求と応答のrecordは、全componentの`@param`と、対象のpropertyの`example`を持つ。

```java
/**
 * テナントに所属している利用者の役割を変える API の本文。
 *
 * @param role 新しい役割のコード値（ADMIN、MEMBER）
 * @param lockNo 画面が読んだテナントのロック番号
 */
public record ChangeMemberRoleRequest(
    @NotNull @Pattern(regexp = "^(ADMIN|MEMBER)$") @Schema(example = "MEMBER") String role,
    @NotNull @Min(1) @Schema(example = "1") long lockNo) {}

/**
 * テナントの所属の一覧の 1 ページを items で包んで返す API の本文。
 *
 * @param lockNo 所属を変える操作の本文で送り返す、テナントのロック番号
 * @param items 読んだページの、所属している利用者。所属した順に並ぶ
 * @param totalItems テナントに所属している利用者の全件の数
 */
public record TenantMembersDetailsResponse(
    @NotNull @Schema(example = "1") long lockNo,
    @NotNull List<TenantMembersDetailsResponse.TenantMemberResponse> items,
    @NotNull @Schema(example = "42") long totalItems) {}
```

## 旧リポジトリの方式を採らない理由

spring-modulith-ai-harnessの方式は次の理由で採らない。

- summaryを`@Operation`に書かないのは、Javadocと同じ説明を二重に保守することになるためである。
- `@ApiResponse`をoperationごとに全部書かないのは、401、403、500は全operationで同じで、customizerで付ければ書き忘れが起きないためである。

## 検査

`task api-lint`は、コミット済みの`openapi/openapi.yaml`を`.spectral.yaml`のルールで検査する。
`task api-lint`と`task api-lint-rules-test`は、warnも失敗にする（`--fail-severity=warn`）。
ルール自体は`task api-lint-rules-test`が合格例と違反例のfixtureで検査する。
`.spectral.yaml`の有効な全ルールは違反例を持ち、どれかを無効にすると`api-lint-rules-test`が落ちる。
springdocの出力の形（Javadocの反映、descriptionからのsummaryと`<p>`の除去、customizer、tag、201と204、example）は、`OpenApiAnnotationConventionTest`がサンプルのControllerで固定する。
springdocやtherapiの版を上げてこのテストが失敗したら、この文書も直す。

## 作成時のチェックリスト

- [ ] ハンドラのJavadocの1行目をsummaryにし、詳細を`<p>`の後に書く。［Spectralで検査：operation-description（説明の有無だけ。summaryの切れ目は自分で点検）］
- [ ] ハンドラの引数ごとに`@param`を書く。［Spectralで検査：oas3-parameter-description（requestBodyの説明は自分で点検）］
- [ ] recordの全componentに`@param`を書く。［Spectralで検査：schema-property-description］
- [ ] 文字列と数値のpropertyに`@Schema(example = "...")`を付ける。［Spectralで検査：schema-property-example］
- [ ] `@Tag(name, description)`をクラスに付ける。［Spectralで検査：operation-tags、tag-description、operation-tag-defined］
- [ ] tagを業務機能のkebab-caseにし、operationに1つだけ付ける。［Spectralで検査：tag-name-format、operation-singular-tag］
- [ ] APIのIDを`UUID`（配列なら`UUID`の要素）にし、`format: uuid`で出す。対象の範囲は[PostgreSQLの主キー](../database/postgresql-primary-keys.md#使い分けの検査)の「使い分けの検査」に示す。［Spectralで検査：public-id-uuid］
- [ ] `@Operation(operationId = "...")`を明示する。［Spectralで検査：operation-id-naming（形だけ。明示は自分で点検）］
- [ ] 404、409、422を起きるoperationにだけ`ref`で書く。［Spectralで検査：error-response-problem-detail（参照の形だけ。付け忘れは自分で点検）］
- [ ] `@ApiResponse`を書いたハンドラに成功応答（200、201、204）も書く。［Spectralで検査：operation-success-response］
- [ ] `page`を受けるGETの200は`Link`ヘッダーを持つ。［Spectralで検査：paged-list-link-header］
- [ ] 201は`Location`ヘッダー、204は本文なしにし、200を残さない。［Spectralで検査：created-location-header（204の本文と200の残りは自分で点検）］
- [ ] `@Operation(summary, description)`、`@Schema(description)`、`///`を使わない。［自分で点検］
- [ ] クエリパラメータを`@ParameterObject`や`@ModelAttribute`でまとめて受けない。POST、PUT、PATCH、`lockNo`以外のDELETEは`in: query`を使わない（GETとHEADだけで使う）。［Spectralで検査：query-parameter-get-only（まとめて受けないことは自分で点検）］
- [ ] POST、PUT、PATCH、DELETEのoperationには、`OpenApiConfig`のcustomizerが必須の`Idempotency-Key`ヘッダーを付ける。Controllerの`IdempotencyKey`の引数は契約に出ないので、ヘッダーのパラメータの注釈を書かない（引数の受け方は[Controller](../backend/class-roles/controller.md)）。テナントを選ぶ前の操作は`@Operation(extensions = @Extension(properties = @ExtensionProperty(name = "x-idempotency-key", value = "none")))`で除き、今は`selectTenant`だけである（[ADR-126](../adr/ADR-126-require-idempotency-key-on-all-non-safe-business-apis.md)）。［Spectralで検査：idempotency-key-required（参照の有無だけ）。除くoperationの一覧は`OpenApiContractTest`で検査］
- [ ] `/api/**`のoperationは`OpenApiConfig`の既定のCookieセッションの`security`を要する。認証なしにするoperationには空の`@SecurityRequirements`を付け、`SecurityConfig`の`permitAll`と合わせる。［Spectralで検査：operation-security（`security`の有無だけ。`permitAll`との一致は自分で点検）］
- [ ] パスをkebab-caseにし、2xxの応答の配列をトップレベルにしない。［Spectralで検査：path-kebab-case、path-kebab-case-resource、no-top-level-array-response］

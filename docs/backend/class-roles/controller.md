---
type: Convention
title: クラスの役割：Controller
description: presentation.web に置き、集約ごとの HTTP API を受ける Controller の定義、置き場所と命名、HTTP の形（201 と Location、204、404）、必須の記述、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。HTTP API のエンドポイントを作るとき、ステータスコードと Location を確かめるときに読む。
tags: [convention, backend, class-role]
---

# クラスの役割：Controller

`<Aggregate>Controller` は、集約ごとの HTTP API を受ける Spring MVC の Controller であり、`presentation.web` に package-private で置く。
更新は Request とパス変数から Command を作って CommandHandler を呼び、参照は `<Feature>Queries` を呼ぶ。
ステータスコード、`Location`、一覧の包み方は docs/web-api の規約に従う。
役割の決定理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に示す。

## 定義

HTTP の入力と出力をユースケースの入力と出力に変換する場所を、集約ごとに一つ決める。
**Controller**（`<Aggregate>Controller`）は、一つの集約のリソースの URL を受け、[CommandHandler](command-handler.md) か[参照のインタフェース](feature-queries.md)の呼び出しに変換するクラスである。
HTTP のメソッド、ステータスコード、ヘッダは Controller だけが扱う。

Controller は業務処理の置き場所ではない。
業務規則、トランザクション、集約の保存を Controller に書かない。

Controller は Domain の型と Repository を使わない。
Domain の型を Application の外へ出さず、HTTP API の形と Domain を独立に変えられるようにするためである。
入力は [Request](request.md) と [Command](command.md)、出力は [Result](result.md) と [Response](response.md) で受け渡す。

## 置き場所と命名

- `com.example.demo.<feature>.presentation.web` に置く。Request と Response はサブパッケージの `request` と `response` に置き、このパッケージには Controller だけを置く。
- 名前は集約の名前に `Controller` を付ける（`OrderController`）。
- `@RequestMapping` のパスは `/api/v{version}/` に集約の複数形を付け（`/api/v{version}/orders`）、`version` に API のバージョンを書く（`version = "1"`）。
  `ApiVersionArchTest` が検査する（[APIの互換性と廃止](../../web-api/versioning.md)）。
  URL の形は[Web APIの方式とURLの設計](../../web-api/api-style.md)に従う。
- ハンドラメソッドの名前は操作の動詞にする（`place`、`confirm`、`cancel`、`details`、`search`）。
- ハンドラメソッドには `@Operation(operationId = "...")` で operationId を明示する（`placeOrder`、`confirmOrder`、`cancelOrder`、`findOrderById`、`listOrders`）。
  名前は[Web APIの方式とURLの設計](../../web-api/api-style.md#operationid)の「operationId」に従う。

注文の Controller は、次の HTTP の形にする。

- **`POST /api/v1/orders`**：`PlaceOrderRequest` を受けて注文を受け付け、201 と作成した注文の URI の `Location` を返し、本文を返さない。
- **`POST /api/v1/orders/{orderId}/confirm`**：ロック番号を持つ `ConfirmOrderRequest` を受け、パス変数と合わせて `ConfirmOrderCommand` を作って確定し、204 を返す。
- **`POST /api/v1/orders/{orderId}/cancel`**：ロック番号を持つ `CancelOrderRequest` を受け、パス変数と合わせて `CancelOrderCommand` を作って取り消し、204 を返す。
- **`GET /api/v1/orders/{orderId}`**：`OrderQueries.findDetails` の結果を、ロック番号を含む `OrderDetailsResponse` にして 200 で返す。
  注文がなければ `shared.failure` の `NotFoundException` を投げ、`ApiExceptionHandler` が 404 にする。
- **`GET /api/v1/orders?customerId=…`**：`OrderQueries.search` の結果を `OrderSummaryListResponse` の `items` に入れて 200 で返す。

確定と取消は、[Web APIの方式とURLの設計](../../web-api/api-style.md)の「カスタムメソッド」の形にする。
ロック番号の受け渡しは[更新の競合制御](../../web-api/optimistic-locking.md)に、作成の応答は[HTTPメソッドの使い分け](../../web-api/http-methods.md)の「作成」に、ステータスコードは[HTTPステータスコードの選択](../../web-api/status-codes.md)に、一覧の形は[レスポンスボディの形式](../../web-api/response-body.md)に従う。

## 必須の記述

- `@RestController` と `@RequestMapping(path = "/api/v{version}/<resources>", version = "1")` を付けた package-private の `class` にし、`final` を付けない。
- クラスに `@Tag(name = "<feature>", description = "...")` を付ける。
  tag の名前は業務機能のパッケージ名の kebab-case にする（[OpenAPIのアノテーションとJavadoc](../../web-api/openapi-annotations.md)）。
- 依存は package-private のコンストラクタで受け取る。
- ハンドラメソッドは、マッピングのアノテーションの次の行に `/* package */` を書いた package-private のメソッドにする。
- 状態を変える操作は `@Valid @RequestBody` で Request を受け、`request.toCommand(...)` で Command にする。
  パス変数の値は `toCommand` の引数で渡す（`request.toCommand(orderId)`）。
  `Idempotency-Key` を求める操作は、パス変数の次の引数を注釈のない `final IdempotencyKey idempotencyKey` にし、`toCommand` の引数で渡す（[ADR-126](../../adr/ADR-126-require-idempotency-key-on-all-non-safe-business-apis.md)）。
  ヘッダーを読む注釈も、契約のパラメータの注釈も書かない。
  応答は、1 回目と再送で同じ方法（201 と `Location`、204）で作る。
  DELETE は本文を持たないため、`@RequestParam @Min(1) long lockNo` で受けた値を Request に渡す（[Request](request.md#delete-の入力)）。
- 作成は `ServletUriComponentsBuilder.fromCurrentRequest()` で `Location` の URI を作り、`ResponseEntity.created(location).build()` を返す。
- 本文のない更新は `ResponseEntity.noContent().build()` を返す。
- 参照は `<Feature>Queries` を呼び、`XxxResponse.from(...)` で応答にする。
  見つからないときは `NotFoundException` を投げる（[業務上の失敗の例外](business-exception.md)）。
- 例外を catch しない。
  エラー応答は `ApiExceptionHandler` が Problem Details にする。
- Controller だけが投げる 422 は、同じ `presentation.web` に置いた `FailureReason` の enum の定数を `BusinessRuleViolationException` に渡す（[業務上の失敗の例外](business-exception.md#422-の理由の-enum)）。
- クラス、フィールド、コンストラクタ、ハンドラメソッドに Javadoc を書く。
  ハンドラメソッドの Javadoc は 1 行目を OpenAPI の summary にし、詳細を `<p>` の後に書き、引数ごとの `@param` と `@return` を書く。
- 404、409、422 は起きるハンドラメソッドにだけ `@ApiResponse(responseCode, ref = "#/components/responses/<Name>Problem")` で書き、そのときは成功応答の `@ApiResponse` も書く。
- `presentation.web` のパッケージに `@NullMarked` を宣言する `package-info.java` を置く。

## 依存してよい型、してはいけない型

- **依存してよい型**：`java..` の標準型、`org.jspecify..`、同じ `presentation.web` の Request と Response、同じモジュールの `application` の Command、Result、CommandHandler、自モジュールのルートの `<Feature>Queries`、参照の結果、検索条件、Spring MVC の型、Jakarta Bean Validation の `@Valid`、`io.swagger.v3.oas.annotations` の `@Operation`、`shared.idempotency` の `IdempotencyKey`、`@Tag`、`@ApiResponse`、`@Header`、`@Content`、`@Schema`。
- **依存してはいけない型**：Domain の型（集約、値オブジェクト、Repository）、`<Feature>QueryService`、Infrastructure の型、jOOQ の API と生成型、他モジュールの型、`@Transactional`。

## 最小の例と典型的な例

最小の例は、パス変数の注文 ID と本文のロック番号で注文を取り消す `OrderController` である。

```java
package com.example.demo.ordering.presentation.web;

/** 注文の HTTP API。 */
@RestController
@RequestMapping(path = "/api/v{version}/orders", version = "1")
@Tag(name = "ordering", description = "注文の API")
class OrderController {

  /** 注文を取り消す CommandHandler。 */
  private final CancelOrderCommandHandler cancelOrder;

  /** 依存を受け取る。 */
  /* package */ OrderController(final CancelOrderCommandHandler cancelOrder) {
    this.cancelOrder = cancelOrder;
  }

  /**
   * 注文を取り消す。
   *
   * <p>取り消せない状態なら 409 を返す。
   *
   * @param orderId 取り消す注文の ID
   * @param request 画面が読んだ注文のロック番号
   * @return 本文のない 204 の応答
   */
  @Operation(operationId = "cancelOrder")
  @ApiResponse(responseCode = "204")
  @ApiResponse(responseCode = "409", ref = "#/components/responses/ConflictProblem")
  @PostMapping("/{orderId}/cancel")
  /* package */ ResponseEntity<Void> cancel(
      @PathVariable final UUID orderId, @Valid @RequestBody final CancelOrderRequest request) {
    cancelOrder.handle(request.toCommand(orderId));
    return ResponseEntity.noContent().build();
  }
}
```

典型的な例は、残りの操作を足した `OrderController` である（抜粋）。
依存は `placeOrder`、`confirmOrder`、`cancelOrder`、`orderQueries` の四つである。
`confirm` は `cancel` と同じ形なので省く。
`search` は `@ApiResponse` を書かないため、springdoc が 200 を付ける。

```java
/**
 * 注文を受け付ける。
 *
 * <p>作成した注文の URI を Location に入れて返す。
 *
 * @param request 受け付ける注文の内容
 * @return 本文のない 201 の応答
 */
@Operation(operationId = "placeOrder")
@ApiResponse(
    responseCode = "201",
    headers =
        @Header(
            name = "Location",
            description = "作成した注文の URI",
            schema = @Schema(type = "string", format = "uri")))
@ApiResponse(responseCode = "422", ref = "#/components/responses/UnprocessableContentProblem")
@PostMapping
/* package */ ResponseEntity<Void> place(@Valid @RequestBody final PlaceOrderRequest request) {
  final PlaceOrderResult result = placeOrder.handle(request.toCommand());
  final URI location =
      ServletUriComponentsBuilder.fromCurrentRequest()
          .path("/{orderId}")
          .buildAndExpand(result.orderId())
          .toUri();
  return ResponseEntity.created(location).build();
}

/**
 * 注文の詳細を返す。
 *
 * <p>注文がなければ 404 を返す。
 *
 * @param orderId 注文の ID
 * @return 注文の詳細
 */
@Operation(operationId = "findOrderById")
@ApiResponse(responseCode = "200")
@ApiResponse(responseCode = "404", ref = "#/components/responses/NotFoundProblem")
@GetMapping("/{orderId}")
/* package */ OrderDetailsResponse details(@PathVariable final UUID orderId) {
  return orderQueries
      .findDetails(orderId.toString())
      .map(OrderDetailsResponse::from)
      .orElseThrow(() -> new NotFoundException("order not found: orderId=" + orderId));
}

/**
 * 顧客の注文の一覧を返す。
 *
 * <p>一覧は items で包んで返す。
 *
 * @param customerId 注文した顧客の ID
 * @return 顧客の注文の一覧
 */
@Operation(operationId = "listOrders")
@GetMapping
/* package */ OrderSummaryListResponse search(@RequestParam final UUID customerId) {
  return new OrderSummaryListResponse(
      orderQueries.search(new OrderSearchCriteria(customerId.toString())).stream()
          .map(OrderSummaryResponse::from)
          .toList());
}
```

## 対応するテスト

`ApiContractTest` と同じく、`@SpringBootTest`、`@AutoConfigureMockMvc`、`@Import(SharedTestConfiguration.class)` で MockMvc のテストを書く。
ステータスコード、`Location`、Problem Details、Request の制約の違反を HTTP の形で確かめる。
更新の操作には `with(user(...))` と `with(csrf())` を付ける。

テストメソッドには `@ContractCase(method, path, status)` を付け、確かめる operation と status の組を宣言する。
`path` は OpenAPI の path の形（`/api/v1/orders/{orderId}`）で書き、宣言する status はそのテストが `andExpect(status()...)` で期待する値に限る。
`ApiContractCoverageTest` は、コミット済みの `openapi/openapi.yaml` の組のうち宣言のないものがあれば失敗する（[ADR-077](../../adr/ADR-077-check-contract-test-coverage-per-response-status.md)）。
401 と更新の 403 は `ApiContractTest` が全 operation をまとめて確かめる。
送る要求は宣言から作る（`@ArgumentsSource(ContractCaseArguments.class)`）ので、新しい operation を足したらその宣言だけを加える。

```java
/** 注文の HTTP API の契約を検証する。 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(SharedTestConfiguration.class)
class OrderControllerTest {

  /** 実際の Spring MVC と Security filter chain を通すクライアント。 */
  @Autowired private MockMvc mockMvc;

  @Test
  @DisplayName("明細のない注文の受付は 400 の Problem Details を返す")
  @ContractCase(method = RequestMethod.POST, path = "/api/v1/orders", status = 400)
  void placeWithoutLinesReturnsBadRequest() throws Exception {
    mockMvc
        .perform(
            post("/api/v1/orders")
                .with(user("test-user"))
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"customerId\":\"3a9d6e1f-8b2c-4d7e-a5f0-6c1b2e3d4f5a\",\"lines\":[]}"))
        .andExpect(status().isBadRequest())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.status").value(400));
  }
}
```

## アンチパターン

- Controller から Repository や集約を使う。
- 業務規則や状態の判定を Controller に書く。
- 例外を catch して、独自のエラー応答を作る。
  エラー応答の形が API ごとにばらつく。
- ルートの record（`OrderDetails`）をそのまま JSON で返す。
- 一覧を JSON の配列のまま返す。
- 作成の応答で 200 と本文を返し、`Location` を返さない。
- 確定や取消を `PUT /api/v1/orders/{orderId}` の状態の書き換えで表す。
- 確定や取消で、ロック番号を受けずにパス変数だけで Command を作る。
  画面が読んだ後に他の人が変えた注文を、気付かずに上書きする。
- 画面ごとに Controller を作り、同じ集約の API を複数のクラスに分ける。

## 作成時のチェックリスト

- [ ] `presentation.web` に置き、名前を `Controller` で終える。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.controllersResideInPresentationWeb］
- [ ] Domain の型と Repository に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.presentationDoesNotDependOnDomain］
- [ ] Infrastructure に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.dependenciesPointInward］
- [ ] `ResponseStatusException`、`ProblemDetail`、`ErrorResponse`、`@ExceptionHandler`、`@ResponseStatus`（成功の応答も含む）、`HttpStatus.CONFLICT`、`HttpStatus.UNPROCESSABLE_CONTENT` を使わず、エラー応答のステータスと本文を Controller で決めない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.httpErrorsAreMappedOnlyInErrorPresentationWeb］
- [ ] `@Transactional` を付けない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.transactionalMethodsArePublicApplicationMethods］
- [ ] ハンドラメソッドに `@Operation(operationId = "...")` を付け、名前を api-style.md の「operationId」の形にする。［Spectral で検査：operation-id-naming（形だけ。語彙は自分で点検）］
- [ ] クラスに `@Tag(name, description)` を付け、tag を業務機能の kebab-case にし、`-controller` で終えない。［Spectral で検査：tag-name-format、tag-description、operation-singular-tag］
- [ ] ハンドラメソッドの Javadoc の 1 行目を summary にし、詳細を `<p>` の後に書く。［Spectral で検査：operation-description（説明の有無だけ。summary の切れ目は自分で点検）］
- [ ] 404、409、422 は起きるハンドラメソッドにだけ `ref` で書き、成功応答の `@ApiResponse` も書く。［Spectral で検査：error-response-problem-detail、operation-success-response（付け忘れは自分で点検）］
- [ ] [OpenAPIのアノテーションとJavadoc](../../web-api/openapi-annotations.md) のチェックリストを満たす。［自分で点検］
- [ ] 集約ごとに一つ作り、`@RequestMapping(path = "/api/v{version}/<resources>", version = "1")` を付けた package-private の class にする。［ArchUnit で検査：ApiVersionArchTest］
- [ ] 状態を変える操作は `@Valid` の Request を `toCommand(...)` で Command にし、パス変数の値は引数で渡す。［自分で点検］
- [ ] POST、PUT、PATCH、DELETE のハンドラメソッドは、パス変数の次の引数で `IdempotencyKey` を受ける。［ArchUnit で検査：IdempotencyArchTest.unsafeHandlersTakeIdempotencyKey］
- [ ] 既存の集約を変える操作は、ロック番号を本文の Request で受ける。DELETE はクエリパラメータで受け、Request に渡す。［自分で点検］
- [ ] 作成は 201 と `Location`、本文のない更新は 204、見つからない参照は 404 を返す。［自分で点検］
- [ ] 参照は `<Feature>Queries` を呼んで `from(...)` で Response にし、一覧は `items` で包む。［自分で点検］
- [ ] 例外を catch せず、try と catch を書かずに `ApiExceptionHandler` に任せる。［自分で点検］
- [ ] 見つからない参照は `NotFoundException` で投げる。［自分で点検］
- [ ] クラスに `@Validated` を付けない。入力検証は `@Valid` と引数の制約で行う。［自分で点検］
- [ ] クラス、フィールド、コンストラクタ、ハンドラメソッドに Javadoc を書く。［自分で点検］
- [ ] MockMvc のテストで、ステータスコードと Problem Details を確かめる。［自分で点検］
- [ ] 契約の operation と status の組ごとに、`@ContractCase` を付けたテストがある。［JUnit で検査：ApiContractCoverageTest（宣言と期待する status の一致は自分で点検）］
- [ ] `presentation.web` のパッケージに `@NullMarked` の `package-info.java` を置く。［Error Prone で検査：RequireExplicitNullMarking］

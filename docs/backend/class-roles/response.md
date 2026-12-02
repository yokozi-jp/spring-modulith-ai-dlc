---
type: Convention
title: クラスの役割：Response
description: presentation.web に置き、参照の結果を HTTP の応答にする record（Response）の定義、置き場所と命名、必須の記述（static の from と items）、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。参照の結果を返す API の応答を作るとき、応答の項目を足すときに読む。
tags: [convention, backend, class-role]
---

# クラスの役割：Response

`<QueryResult>Response` は、参照の結果を HTTP の応答の JSON にする record であり、`presentation.web.response` に置く。
ルートの参照の結果から static の `from(...)` で作り、一覧は `items` に配列を持つ record で包む。
ルートの record を JSON としてそのまま返さない。
役割の決定理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に示す。

## 定義

[参照の結果](query-result.md)は他モジュールとの契約であり、API の応答は HTTP の利用者との契約である。
**Response**（`<QueryResult>Response`）は、`<Feature>Queries` が返す参照の結果を、API の応答の形にした record である。
[Controller](controller.md) が `from(...)` で作って返し、Jackson が JSON にする。

Response は Domain の型を持たない。
集約や値オブジェクトからは作らず、ルートの record からだけ作る。

## 置き場所と命名

- `com.example.demo.<feature>.presentation.web.response` に置く。
- 名前は参照の結果の名前に `Response` を付ける（`OrderDetails` から `OrderDetailsResponse`、`OrderSummary` から `OrderSummaryResponse`）。
- 一覧は、1行の Response の名前の `Response` の前に `List` を入れ、`items` の component で包む（`OrderSummaryListResponse`）。
- 繰り返す項目は、ネストした record `Line` にする（`OrderDetailsResponse.Line`）。

## 必須の記述

- `public record` にし、Jackson のアノテーションを付けない。
- component は Java の標準型と、自分にネストした record だけにする。
- 注文や顧客を指す ID の component は `UUID` にし、OpenAPI に `format: uuid` で出す（`public-id-uuid`、[主キーと公開する ID](../../database/postgresql-primary-keys.md)）。
  参照の結果の文字列の ID は、`from` で `UUID.fromString(...)` にする。
- 日時は `Instant` にし、`Z` 付きの RFC 3339 の文字列で出す。
- 区分値（`status`）は、参照の結果の文字列をそのまま入れ、表示名を返さない。
- 1行と詳細の Response は、参照の結果の `lockNo` を `long lockNo` に持つ。
  クライアントは、この値を更新の本文で送り返す（[更新の競合制御](../../web-api/optimistic-locking.md)）。
- 1行と詳細の Response は、`public static <QueryResult>Response from(final <QueryResult> ...)` で作る。
- 一覧の Response は `items` だけを持ち、Controller が 1行の Response の `from` で作ったリストを渡す。
- `List` の component は、コンパクトコンストラクタで `List.copyOf` に置き換える。
- record、ネストした record、`from` に Javadoc を書く。
  record の Javadoc には全 component の `@param` を書く（OpenAPI の property の説明になる）。
- 文字列、数値、日時の component に `@Schema(example = "...")` を付ける。
  enum、boolean、ネストした record、`List` には付けない（[OpenAPIのアノテーションとJavadoc](../../web-api/openapi-annotations.md#example)）。
- `presentation.web` のパッケージの `package-info.java` は Controller と共有する。

応答の形は[レスポンスボディの形式](../../web-api/response-body.md)に、日時の形式は[日時とタイムゾーンの規約](../../datetime/timezone-conventions.md)に従う。

## 依存してよい型、してはいけない型

- **依存してよい型**：`java..` の標準型、`org.jspecify..`、自モジュールのルートの参照の結果、同じ `presentation.web` の Response、自分にネストした record、`io.swagger.v3.oas.annotations.media.Schema`（`example` だけに使う）。
- **依存してはいけない型**：Domain の型（`Order`、`Money`、`OrderStatus`）、`application` の Command と Result、Infrastructure の型、jOOQ の生成型、Jackson のアノテーション、他モジュールの型。

## 最小の例と典型的な例

最小の例は、一覧の1行の `OrderSummaryResponse` と、それを包む `OrderSummaryListResponse` である。

```java
package com.example.demo.ordering.presentation.web;

import com.example.demo.ordering.OrderSummary;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * 注文の一覧の1行を返す API の本文。
 *
 * @param orderId 注文の ID
 * @param status 注文の状態の区分値
 * @param total 注文の合計金額
 * @param placedAt 注文を受け付けた時刻
 * @param lockNo 更新の本文で送り返すロック番号
 */
public record OrderSummaryResponse(
    @Schema(example = "5f0c2a8e-7d1b-4c3a-9e6f-1a2b3c4d5e6f") UUID orderId,
    @Schema(example = "PLACED") String status,
    @Schema(example = "1900") BigDecimal total,
    @Schema(example = "2026-10-03T00:00:00Z") Instant placedAt,
    @Schema(example = "1") long lockNo) {

  /** 参照の結果から作る。 */
  public static OrderSummaryResponse from(final OrderSummary summary) {
    return new OrderSummaryResponse(
        UUID.fromString(summary.orderId()),
        summary.status(),
        summary.total(),
        summary.placedAt(),
        summary.lockNo());
  }
}
```

```java
// com.example.demo.ordering.presentation.web.response.OrderSummaryListResponse（宣言だけ）
/**
 * 注文の一覧を items で包んで返す API の本文。
 *
 * @param items 注文の一覧の行
 */
public record OrderSummaryListResponse(List<OrderSummaryResponse> items) {

  /** 一覧を変更できないリストとして持つ。 */
  public OrderSummaryListResponse {
    items = List.copyOf(items);
  }
}
```

典型的な例は、明細をネストした record で持つ `OrderDetailsResponse` である。

```java
// com.example.demo.ordering.presentation.web.response.OrderDetailsResponse（宣言だけ）
/**
 * 注文の詳細を返す API の本文。
 *
 * @param orderId 注文の ID
 * @param customerId 注文した顧客の ID
 * @param status 注文の状態の区分値
 * @param lines 注文の明細
 * @param subtotal 割引前の小計
 * @param discount 割引額
 * @param total 割引後の合計金額
 * @param placedAt 注文を受け付けた時刻
 * @param lockNo 更新の本文で送り返すロック番号
 */
public record OrderDetailsResponse(
    @Schema(example = "5f0c2a8e-7d1b-4c3a-9e6f-1a2b3c4d5e6f") UUID orderId,
    @Schema(example = "3a9d6e1f-8b2c-4d7e-a5f0-6c1b2e3d4f5a") UUID customerId,
    @Schema(example = "PLACED") String status,
    List<OrderDetailsResponse.OrderLineResponse> lines,
    @Schema(example = "2000") BigDecimal subtotal,
    @Schema(example = "100") BigDecimal discount,
    @Schema(example = "1900") BigDecimal total,
    @Schema(example = "2026-10-03T00:00:00Z") Instant placedAt,
    @Schema(example = "1") long lockNo) {

  /** 明細を変更できないリストとして持つ。 */
  public OrderDetailsResponse {
    lines = List.copyOf(lines);
  }

  /** 参照の結果から作る。 */
  public static OrderDetailsResponse from(final OrderDetails details) {
    return new OrderDetailsResponse(
        UUID.fromString(details.orderId()),
        UUID.fromString(details.customerId()),
        details.status(),
        details.lines().stream().map(OrderLineResponse::from).toList(),
        details.subtotal(),
        details.discount(),
        details.total(),
        details.placedAt(),
        details.lockNo());
  }

  /**
   * 注文の明細の1行。
   *
   * @param lineNumber 明細の行番号
   * @param productCode 商品のコード
   * @param quantity 注文した数量
   * @param unitPrice 商品の単価
   */
  public record OrderLineResponse(
      @Schema(example = "1") int lineNumber,
      @Schema(example = "P-0001") String productCode,
      @Schema(example = "2") int quantity,
      @Schema(example = "1000") BigDecimal unitPrice) {

    /** 参照の結果の明細から作る。 */
    public static OrderLineResponse from(final OrderDetails.Line line) {
      return new OrderLineResponse(
          line.lineNumber(), line.productCode(), line.quantity(), line.unitPrice());
    }
  }
}
```

## 対応するテスト

`@JsonTest` で、Response が規約どおりの JSON になることを確かめる。
テストは Response と同じ `presentation.web` パッケージのテストソースに置く。

```java
/** 注文の一覧の応答の JSON を検証する。 */
@JsonTest
class OrderSummaryListResponseTest {

  /** application.yaml の spring.jackson 設定が適用された JsonMapper。 */
  @Autowired private JsonMapper jsonMapper;

  @Test
  @DisplayName("一覧を items に入れ、受付時刻を Z 付きの文字列にし、ロック番号を返す")
  void writesItemsWithUtcInstant() {
    final OrderSummaryListResponse response =
        new OrderSummaryListResponse(
            List.of(
                new OrderSummaryResponse(
                    UUID.fromString("5f0c2a8e-7d1b-4c3a-9e6f-1a2b3c4d5e6f"),
                    "PLACED",
                    new BigDecimal("1900"),
                    Instant.parse("2026-10-03T00:00:00Z"),
                    1L)));

    assertThat(jsonMapper.writeValueAsString(response))
        .as("1行の注文の一覧の JSON")
        .startsWith("{\"items\":[")
        .contains("\"placedAt\":\"2026-10-03T00:00:00Z\"")
        .contains("\"lockNo\":1");
  }
}
```

## アンチパターン

- ルートの record（`OrderDetails`）や `List<OrderSummary>` を Controller からそのまま返す。
  他モジュールとの契約と API の契約が一つになり、片方の変更がもう片方に及ぶ。
- 一覧を JSON の配列のまま返す。
- 集約や値オブジェクトを Response に持たせる、または集約から作る。
  Domain の型が Application の外へ出て、HTTP API の形と Domain を独立に変えられなくなる。
- 変換を Controller の private メソッドや Mapper のクラスに書く。
- 区分値の表示名を返す。
- 日時を整形済みの `String` や `LocalDateTime` で返す。

## 作成時のチェックリスト

- [ ] `presentation.web.response` の record にする。［ArchUnit で検査：ClassRoleArchTest.requestsAndResponsesArePresentationWebRecords］
- [ ] Domain の型に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.presentationDoesNotDependOnDomain］
- [ ] 名前を参照の結果の名前に `Response` を付けた形にし、一覧は `items` を持つ `<1行の名前>ListResponse` で包む。［自分で点検］
- [ ] 1行と詳細は static の `from` でルートの record から作る。［自分で点検］
- [ ] 日時は `Instant`、区分値は参照の結果の文字列のままにする。［自分で点検］
- [ ] 1行と詳細の Response に `long lockNo` を持つ。［自分で点検］
- [ ] `List` の component をコンパクトコンストラクタで `List.copyOf` に置き換える。［自分で点検］
- [ ] Jackson のアノテーションを付けない。［自分で点検］
- [ ] record、ネストした record、`from` に Javadoc を書く。［自分で点検］
- [ ] record とネストした record の全 component に `@param` を書く。［Spectral で検査：schema-property-description］
- [ ] 文字列、数値、日時の component に `@Schema(example = "...")` を付ける。［Spectral で検査：schema-property-example］
- [ ] `@JsonTest` で JSON の形を確かめる。［自分で点検］
- [ ] `presentation.web` のパッケージに `@NullMarked` の `package-info.java` がある。［Error Prone で検査：RequireExplicitNullMarking］

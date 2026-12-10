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
- 名前は参照の結果の名前に `Response` を付ける（`TenantMembersDetails` から `TenantMembersDetailsResponse`、`MembershipSummary` から `MembershipResponse`）。
- 一覧は、1行の Response の名前の `Response` の前に `List` を入れ、`items` の component で包む（`MembershipListResponse`）。
- テーブル画面の一覧は、`items` と `long totalItems` を API ごとの Response の component に持つ。
  `items` と `totalItems` を持つ総称型の共通の Response を作らない（理由は [ADR-155](../../adr/ADR-155-use-page-and-limit-for-table-screen-lists.md)）。
- 繰り返す項目は、ネストした record `Line` にする（`TenantMembersDetailsResponse.TenantMemberResponse`）。

## 必須の記述

- `public record` にし、Jackson のアノテーションを付けない。
- component は Java の標準型と、自分にネストした record だけにする。
- テナントや利用者を指す ID の component は `UUID` にし、OpenAPI に `format: uuid` で出す（`public-id-uuid`、[主キーと公開する ID](../../database/postgresql-primary-keys.md)）。
  参照の結果の文字列の ID は、`from` で `UUID.fromString(...)` にする。
- 日時は `Instant` にし、`Z` 付きの RFC 3339 の文字列で出す。
- 区分値（`status`）は、参照の結果の文字列をそのまま入れ、表示名を返さない。
- 1行と詳細の Response は、参照の結果の `lockNo` を `long lockNo` に持つ。
  クライアントは、この値を更新の本文で送り返す（[更新の競合制御](../../web-api/optimistic-locking.md)）。
- 1行と詳細の Response は、`public static <QueryResult>Response from(final <QueryResult> ...)` で作る。
- 例外として、セッションの利用者から作る Response（`CurrentUserResponse`）は、参照の結果がないため `from` を持たず、Controller が `@AuthenticationPrincipal` の値から作る。
  Response は Spring Security の型（`OidcUser`）に依存しない。
  更新の対象でないため、`lockNo` も持たない。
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
- **依存してはいけない型**：Domain の型（`Tenant`、`Role`、`UserId`）、`application` の Command と Result、Infrastructure の型、jOOQ の生成型、Jackson のアノテーション、他モジュールの型。

## 最小の例と典型的な例

最小の例は、一覧の1行の `MembershipResponse` と、それを包む `MembershipListResponse` である（`backend/src/main/java/com/example/demo/tenancy/presentation/web/response/MembershipResponse.java`）。

```java
package com.example.demo.tenancy.presentation.web.response;

/**
 * 利用者のテナントへの所属を返す API の本文。
 *
 * @param tenantId 所属するテナントの ID
 * @param tenantName 所属するテナントの名前
 */
public record MembershipResponse(
    @NotNull @Schema(example = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b") UUID tenantId,
    @NotNull @Schema(example = "株式会社サンプル") String tenantName) {

  /** 参照の結果から作る。 */
  public static MembershipResponse from(final MembershipSummary summary) {
    return new MembershipResponse(UUID.fromString(summary.tenantId()), summary.tenantName());
  }
}
```

```java
// com.example.demo.tenancy.presentation.web.response.MembershipListResponse（宣言だけ）
/**
 * 利用者の所属の一覧を items で包んで返す API の本文。
 *
 * @param items 所属の一覧の行
 */
public record MembershipListResponse(@NotNull List<MembershipResponse> items) {

  /** 一覧を変更できないリストとして持つ。 */
  public MembershipListResponse {
    items = List.copyOf(items);
  }
}
```

典型的な例は、所属の 1 ページをネストした record で持ち、ロック番号と全件の数を返す `TenantMembersDetailsResponse` である（`backend/src/main/java/com/example/demo/tenancy/presentation/web/response/TenantMembersDetailsResponse.java`）。

```java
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
    @NotNull @Schema(example = "42") long totalItems) {

  /** 一覧を変更できないリストとして持つ。 */
  public TenantMembersDetailsResponse {
    items = List.copyOf(items);
  }

  /** 参照の結果から作る。 */
  public static TenantMembersDetailsResponse from(final TenantMembersDetails details) {
    return new TenantMembersDetailsResponse(
        details.lockNo(),
        details.members().stream().map(TenantMemberResponse::from).toList(),
        details.totalItems());
  }

  /**
   * テナントに所属している利用者。
   *
   * @param userId 利用者の ID
   * @param role テナントの中の役割のコード値（ADMIN、MEMBER）
   */
  public record TenantMemberResponse(
      @NotNull @Schema(example = "0b6f2c1e-4d3a-4e5f-8a7b-9c0d1e2f3a4b") UUID userId,
      @NotNull @Schema(example = "MEMBER") String role) {

    /** 参照の結果から作る。 */
    public static TenantMemberResponse from(final TenantMembersDetails.Member member) {
      return new TenantMemberResponse(UUID.fromString(member.userId()), member.role());
    }
  }
}
```

Response は Domain の型を持たない。
集約や値オブジェクトからは作らず、ルートの record からだけ作る。

## 置き場所と命名

- `com.example.demo.<feature>.presentation.web.response` に置く。
- 名前は参照の結果の名前に `Response` を付ける（`TenantMembersDetails` から `TenantMembersDetailsResponse`、`MembershipSummary` から `MembershipResponse`）。
- 一覧は、1行の Response の名前の `Response` の前に `List` を入れ、`items` の component で包む（`MembershipListResponse`）。
- テーブル画面の一覧は、`items` と `long totalItems` を API ごとの Response の component に持つ。
  `items` と `totalItems` を持つ総称型の共通の Response を作らない（理由は [ADR-155](../../adr/ADR-155-use-page-and-limit-for-table-screen-lists.md)）。
- 繰り返す項目は、ネストした record `Line` にする（`TenantMembersDetailsResponse.TenantMemberResponse`）。

## 必須の記述

- `public record` にし、Jackson のアノテーションを付けない。
- component は Java の標準型と、自分にネストした record だけにする。
- テナントや利用者を指す ID の component は `UUID` にし、OpenAPI に `format: uuid` で出す（`public-id-uuid`、[主キーと公開する ID](../../database/postgresql-primary-keys.md)）。
  参照の結果の文字列の ID は、`from` で `UUID.fromString(...)` にする。
- 日時は `Instant` にし、`Z` 付きの RFC 3339 の文字列で出す。
- 区分値（`status`）は、参照の結果の文字列をそのまま入れ、表示名を返さない。
- 1行と詳細の Response は、参照の結果の `lockNo` を `long lockNo` に持つ。
  クライアントは、この値を更新の本文で送り返す（[更新の競合制御](../../web-api/optimistic-locking.md)）。
- 1行と詳細の Response は、`public static <QueryResult>Response from(final <QueryResult> ...)` で作る。
- 例外として、セッションの利用者から作る Response（`CurrentUserResponse`）は、参照の結果がないため `from` を持たず、Controller が `@AuthenticationPrincipal` の値から作る。
  Response は Spring Security の型（`OidcUser`）に依存しない。
  更新の対象でないため、`lockNo` も持たない。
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
- **依存してはいけない型**：Domain の型（`Tenant`、`Role`、`UserId`）、`application` の Command と Result、Infrastructure の型、jOOQ の生成型、Jackson のアノテーション、他モジュールの型。

## 最小の例と典型的な例

最小の例は、一覧の1行の `MembershipResponse` と、それを包む `MembershipListResponse` である（`backend/src/main/java/com/example/demo/tenancy/presentation/web/response/MembershipResponse.java`）。

```java
package com.example.demo.tenancy.presentation.web.response;

/**
 * 利用者のテナントへの所属を返す API の本文。
 *
 * @param tenantId 所属するテナントの ID
 * @param tenantName 所属するテナントの名前
 */
public record MembershipResponse(
    @NotNull @Schema(example = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b") UUID tenantId,
    @NotNull @Schema(example = "株式会社サンプル") String tenantName) {

  /** 参照の結果から作る。 */
  public static MembershipResponse from(final MembershipSummary summary) {
    return new MembershipResponse(UUID.fromString(summary.tenantId()), summary.tenantName());
  }
}
```

```java
// com.example.demo.tenancy.presentation.web.response.MembershipListResponse（宣言だけ）
/**
 * 利用者の所属の一覧を items で包んで返す API の本文。
 *
 * @param items 所属の一覧の行
 */
public record MembershipListResponse(@NotNull List<MembershipResponse> items) {

  /** 一覧を変更できないリストとして持つ。 */
  public MembershipListResponse {
    items = List.copyOf(items);
  }
}
```

典型的な例は、所属をネストした record で持ち、ロック番号を返す `TenantMembersDetailsResponse` である（`backend/src/main/java/com/example/demo/tenancy/presentation/web/response/TenantMembersDetailsResponse.java`）。

```java
/**
 * テナントの所属の一覧を items で包んで返す API の本文。
 *
 * @param lockNo 所属を変える操作の本文で送り返す、テナントのロック番号
 * @param items 所属している利用者。所属した順に並ぶ
 */
public record TenantMembersDetailsResponse(
    @NotNull @Schema(example = "1") long lockNo,
    @NotNull List<TenantMembersDetailsResponse.TenantMemberResponse> items) {

  /** 一覧を変更できないリストとして持つ。 */
  public TenantMembersDetailsResponse {
    items = List.copyOf(items);
  }

  /** 参照の結果から作る。 */
  public static TenantMembersDetailsResponse from(final TenantMembersDetails details) {
    return new TenantMembersDetailsResponse(
        details.lockNo(), details.members().stream().map(TenantMemberResponse::from).toList());
  }

  /**
   * テナントに所属している利用者。
   *
   * @param userId 利用者の ID
   * @param role テナントの中の役割のコード値（ADMIN、MEMBER）
   */
  public record TenantMemberResponse(
      @NotNull @Schema(example = "0b6f2c1e-4d3a-4e5f-8a7b-9c0d1e2f3a4b") UUID userId,
      @NotNull @Schema(example = "MEMBER") String role) {

    /** 参照の結果から作る。 */
    public static TenantMemberResponse from(final TenantMembersDetails.Member member) {
      return new TenantMemberResponse(UUID.fromString(member.userId()), member.role());
    }
  }
}
```

## 対応するテスト

`@JsonTest` で、Response が規約どおりの JSON になることを確かめる。
テストは Response と同じ `presentation.web` パッケージのテストソースに置く。
次は `MembershipListResponse` の例である。

```java
/** 所属の一覧の応答の JSON を検証する。 */
@JsonTest
class MembershipListResponseTest {

  /** application.yaml の spring.jackson 設定が適用された JsonMapper。 */
  @Autowired private JsonMapper jsonMapper;

  @Test
  @DisplayName("一覧を items に入れ、テナントの ID を UUID の文字列で返す")
  void writesItems() {
    final MembershipListResponse response =
        new MembershipListResponse(
            List.of(
                new MembershipResponse(
                    UUID.fromString("6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b"), "株式会社サンプル")));

    assertThat(jsonMapper.writeValueAsString(response))
        .as("1行の所属の一覧の JSON")
        .startsWith("{\"items\":[")
        .contains("\"tenantId\":\"6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b\"");
  }
}
```

## アンチパターン

- ルートの record（`TenantMembersDetails`）や `List<MembershipSummary>` を Controller からそのまま返す。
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

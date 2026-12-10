---
type: Convention
title: クラスの役割：QueryService
description: application に置き、参照のインタフェースを実装する QueryService の定義、置き場所と命名、必須の記述（readOnly のトランザクション）、並び順の変換、ページの切り出し、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。参照のインタフェースを実装するとき、参照のメソッドを足すとき、一覧の sort を Repository の並び順に直すとき、テーブル画面の一覧のページを作るときに読む。
tags: [convention, backend, class-role]
---

# クラスの役割：QueryService

`<Feature>QueryService` は、モジュールルートの `<Feature>Queries` を実装するクラスであり、`application` に package-private で置いて `@Service` を付ける。
public メソッドは `<Feature>Queries` のメソッドだけにし、すべてに `@Transactional(readOnly = true)` を付ける。
`<Aggregate>Repository` で読んだ集約を、ルートの record に変換して返す。
役割の決定理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に示す。

## 定義

参照は、状態を変える CommandHandler とは別のクラスに置く。
**QueryService**（`<Feature>QueryService`）は、[参照のインタフェース](feature-queries.md)の各メソッドを、読み取り専用のトランザクションで実装するクラスである。
自モジュールの Controller と他モジュールは、QueryService ではなく `<Feature>Queries` を使う。

QueryService は状態を変えない。
Repository の `add` と `update` を呼ばず、イベントを発行しない。

QueryService は SQL を書く場所でもない。
jOOQ で画面ごとの射影を読まず、[Repository](repository.md) が返す集約から[参照の結果](query-result.md)を作る。

## 置き場所と命名

- `com.example.demo.<feature>.application` に置く。
- 名前は `<Feature>Queries` の `Queries` を `QueryService` に替える（`TenancyQueries` の実装は `TenancyQueryService`）。
- 機能モジュールに一つ作る。

## 必須の記述

- `@Service` を付けた package-private の `class` にし、`final` を付けない。
- `implements <Feature>Queries` にし、public メソッドは `@Override` を付けたインタフェースのメソッドだけにする。
- public メソッドすべてに `@Transactional(readOnly = true)` を付け、クラスには付けない。
- 依存は `<Aggregate>Repository` だけにし、package-private のコンストラクタで受け取る。
- 引数の標準型を値オブジェクトに変換して Repository を呼ぶ（`new CustomerId(criteria.customerId())`）。
- 集約は、状態を `<aggregate>.state().kind().name()`、役割を `role().name()` のような標準型の値にして、ルートの record に変換する。
  状態の意味の項目は、集約ルートの `is<意味>()` の値（`<aggregate>.isConfirmed()`）を写し、`kind()` で分岐して作らない（[集約](aggregate.md)）。
- クラス、フィールド、コンストラクタに Javadoc を書く。
  `@Override` のメソッドの説明は `<Feature>Queries` の Javadoc に書く。
- `application` のパッケージの `package-info.java` は Command と共有する。

## 並び順の変換

並べ替えできる一覧では、QueryService が検索条件の `sort` の要素（[クエリパラメータ](../../web-api/query-parameters.md#ソート)の `項目名:desc` など）を、Repository が受け取る `domain.model` の `<Aggregate>Sort` に直す。
許可値にない要素は Controller の Bean Validation が 400 で拒否するので、QueryService には検査済みの要素だけが届く。
列への写し方は [jOOQ の Repository](jooq-repository.md#並び順の許可リスト) に、この写し方を選んだ理由は [ADR-081](../../adr/ADR-081-map-list-sort-via-domain-enum-and-exhaustive-switch.md) に示す。

- 要素は最後の `:` で項目名と方向に分け、方向は `asc` と `desc` を `switch` 式で降順かどうかに写す。
- 項目名と enum（`<Aggregate>SortKey`）の対応は、enum から応答 JSON の項目名を返す `default` のない `switch` 式一つに書く。
  enum に定数を足して項目名を書き忘れると、コンパイルが失敗する。
- 項目名（`confirmedAt`）は定数名（`CONFIRMED_AT`）と違うので、`valueOf` を使わず、`<Aggregate>SortKey.values()` をその `switch` 式で項目名に写して enum を探す。
- 対応のない項目名と方向は、Controller の検査とこの対応がずれたプログラムの誤りなので、`IllegalStateException` を投げて 500 にする。
- Controller で OpenAPI に `enum`、`style: form`、`explode: false` を出す書き方は未決である。
  `@Pattern` で検査すると OpenAPI には `enum` ではなく `pattern` が出るので、並べ替えできる最初の一覧 API を作るときに書き方を [Controller](controller.md) に足す。

```java
// com.example.demo.<feature>.application.<Feature>QueryService（抜粋）
@Override
@Transactional(readOnly = true)
public List<<Feature>Summary> search(final <Feature>SearchCriteria criteria) {
  final List<<Aggregate>Sort> sorts = criteria.sort().stream().map(<Feature>QueryService::toSort).toList();
  return repository
      .findByUserSortedBy(new UserId(UUID.fromString(criteria.userId())), sorts)
      .stream()
      .map(<Feature>QueryService::toSummary)
      .toList();
}

/** Controller が検査した sort の要素を並び順に直す。 */
private static <Aggregate>Sort toSort(final String element) {
  final int colon = element.lastIndexOf(':');
  final String itemName = element.substring(0, colon);
  final <Aggregate>SortKey key =
      Arrays.stream(<Aggregate>SortKey.values())
          .filter(candidate -> itemNameOf(candidate).equals(itemName))
          .findFirst()
          .orElseThrow(() -> new IllegalStateException("unknown sort item: " + itemName));
  final boolean descending =
      switch (element.substring(colon + 1)) {
        case "asc" -> false;
        case "desc" -> true;
        default -> throw new IllegalStateException("unknown sort direction: " + element);
      };
  return new <Aggregate>Sort(key, descending);
}

/** 並べる項目を応答 JSON の項目名に写す。項目名と enum の対応はここだけに書く。 */
private static String itemNameOf(final <Aggregate>SortKey key) {
  return switch (key) {
    case CONFIRMED_AT -> "confirmedAt";
    case STATUS -> "status";
  };
}
```

## ページの切り出し

テーブル画面の一覧（[ADR-155](../../adr/ADR-155-use-page-and-limit-for-table-screen-lists.md)）では、QueryService が引数の `page` と `limit` から `shared.paging` の `Paging` を作り、ページを決める。
参照の結果は標準型だけを持つので、`Page` の `items()` と `totalItems()` を結果の `List` と `long totalItems` に写す（[参照の結果](query-result.md)）。

集約の子（`Tenant` の所属）のページは、Repository で集約を 1 回読み、子の一覧を `Page.slice` で切り出す。
QueryService は SQL を書かず、Repository は集約ルートだけを返すので、子のページを読む SQL をどちらにも置かない。
ロック番号、ページの行、`totalItems` が同じ 1 回の読み取りから決まるので、一覧の SQL と件数の SQL が READ COMMITTED で別の時点を読む食い違いが起きない。
この読み方は、要求のたびに集約の子をすべて読む。
上限と次の手は、`TenancyQueryService` の `ponytail:` のコメントに書いてある。

集約ルートの一覧のページを読む Repository のメソッド（`OFFSET`、`LIMIT`、件数の SQL）は、まだない。
最初にそのような一覧を作るときに、Repository のメソッドの形を決める。
そのときも、QueryService は読んだ行と件数から `new Page<>(items, totalItems)` を作り、参照の結果に写す。

```java
// com.example.demo.tenancy.application.TenancyQueryService（抜粋）
private static TenantMembersDetails toMembersDetails(final Tenant tenant, final Paging paging) {
  final Page<TenantMembersDetails.Member> members =
      Page.slice(tenant.members(), paging)
          .map(member ->
              new TenantMembersDetails.Member(
                  member.userId().value().toString(), member.role().name()));
  return new TenantMembersDetails(tenant.lockNo(), members.items(), members.totalItems());
}
```

## 依存してよい型、してはいけない型

- **依存してよい型**：`java..` の標準型、`org.jspecify..`、自モジュールのルートの `<Feature>Queries`、参照の結果、検索条件、同じモジュールの `domain.model` の集約、値オブジェクト、Repository、`shared.paging` の `Paging` と `Page`、`@Service`、`@Transactional`。
- **依存してはいけない型**：jOOQ の API と生成型（`DSLContext`）、`infrastructure.persistence` の型、Command、Result、CommandHandler、Presentation の型、`ApplicationEventPublisher`、外部システムのインタフェース、他モジュールの型。

## 最小の例と典型的な例

最小の例は、Repository の集約を一覧の1行に変換する `memberships` である（`TenancyQueryService` の抜粋）。

```java
// com.example.demo.tenancy.application.TenancyQueryService（抜粋）
@Override
@Transactional(readOnly = true)
public List<MembershipSummary> memberships(final String userId) {
  return membershipRepository.findByUser(new UserId(UUID.fromString(userId))).stream()
      .map(TenancyQueryService::toSummary)
      .toList();
}
```

典型的な例は、`TenancyQueries` の三つのメソッドを実装した `TenancyQueryService` の全体である（`backend/src/main/java/com/example/demo/tenancy/application/TenancyQueryService.java`）。

```java
package com.example.demo.tenancy.application;

/** 利用者の所属とテナントの所属の一覧の参照を、Repository で読んだ集約から作る。 */
@Service
class TenancyQueryService implements TenancyQueries {

  /** 所属を取り出す Repository。 */
  private final MembershipRepository membershipRepository;

  /** テナントを取り出す Repository。 */
  private final TenantRepository tenantRepository;

  /** 所属とテナントを取り出す Repository を受け取る。 */
  /* package */ TenancyQueryService(
      final MembershipRepository membershipRepository, final TenantRepository tenantRepository) {
    this.membershipRepository = membershipRepository;
    this.tenantRepository = tenantRepository;
  }

  @Override
  @Transactional(readOnly = true)
  public List<MembershipSummary> memberships(final String userId) {
    return membershipRepository.findByUser(new UserId(UUID.fromString(userId))).stream()
        .map(TenancyQueryService::toSummary)
        .toList();
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<MembershipSummary> membership(final String userId, final String tenantId) {
    return membershipRepository
        .findByUserAndTenant(
            new UserId(UUID.fromString(userId)), new TenantId(UUID.fromString(tenantId)))
        .map(TenancyQueryService::toSummary);
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<TenantMembersDetails> findMembers(
      final String tenantId, final int page, final int limit) {
    return tenantRepository
        .findById(new TenantId(UUID.fromString(tenantId)))
        .map(tenant -> toMembersDetails(tenant, new Paging(page, limit)));
  }

  /**
   * 読んだ集約の所属からページを切り出す。ロック番号、ページ、全件の数が同じ 1 回の読み取りから決まるので、互いに食い違わない。
   *
   * <p>ponytail: 1 回の要求でテナントの全所属を読む。所属が多くて遅くなったら、Repository にページを読むメソッドを足す。
   */
  private static TenantMembersDetails toMembersDetails(final Tenant tenant, final Paging paging) {
    final Page<TenantMembersDetails.Member> members =
        Page.slice(tenant.members(), paging)
            .map(member ->
                new TenantMembersDetails.Member(
                    member.userId().value().toString(), member.role().name()));
    return new TenantMembersDetails(tenant.lockNo(), members.items(), members.totalItems());
  }

  private static MembershipSummary toSummary(final Membership membership) {
    return new MembershipSummary(
        membership.tenantId().value().toString(),
        membership.tenantName(),
        membership.role().name());
  }
}
```

## 対応するテスト

`@ApplicationModuleTest` でモジュールを起動し、`<Feature>Queries` を通して結果を確かめる。
準備に Repository で保存した集約はコミットされるため、`CleanGeneratedTablesExtension` で各テスト後に後始末する。
書き方は[バックエンドのDBテスト](../testing-database.md)の「コミットするテスト」に従う。

```java
/** <集約>の参照を検証する。 */
@ApplicationModuleTest
@Import(SharedTestConfiguration.class)
@ExtendWith(CleanGeneratedTablesExtension.class)
class <Feature>QueryServiceTest {

  /** テスト対象の参照のインタフェース。 */
  @Autowired private <Feature>Queries queries;

  /** 参照する<集約>を準備する Repository。 */
  @Autowired private <Aggregate>Repository repository;

  @Test
  @DisplayName("保存した<集約>の詳細を、状態の名前で返す")
  void findsDetailsOfSaved<Aggregate>() {
    final <Aggregate> saved = <Aggregate>.<作る動詞>(repository.nextId(), /* 値 */);
    repository.add(saved);

    final <Aggregate>Details details =
        queries
            .findDetails(saved.id().value().toString())
            .orElseThrow(() -> new AssertionError("見つからない: id=" + saved.id().value()));
    assertThat(details.status()).as("id=%s の状態", saved.id().value()).isEqualTo("DRAFT");
  }
}
```

## アンチパターン

- QueryService で jOOQ の `DSLContext` を使い、画面ごとの射影を SQL で読む。
  状態の解釈が集約と SQL の二か所に分かれる。
- 読み取り専用の別のインタフェースを `application` に作り、QueryService から呼ぶ。
- QueryService を public にし、Controller や他モジュールから直接使う。
  `<Feature>Queries` を通らない入口ができる。
- `@Transactional(readOnly = true)` をクラスに付ける、または付け忘れる。
- 集約や値オブジェクトを返す。
- QueryService で集約の状態を変えて保存する。

## 作成時のチェックリスト

- [ ] `application` に置き、同じモジュールのルートの `<Feature>Queries` を実装し、public メソッドすべてに `@Transactional(readOnly = true)` を付ける。［ArchUnit で検査：ClassRoleArchTest.queryServicesImplementModuleQueries］
- [ ] `application` の `@Service` の名前を `QueryService` で終える。［ArchUnit で検査：ClassRoleArchTest.applicationServicesHaveRoleNames］
- [ ] クラスに `@Transactional` を付けない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.transactionalIsNotDeclaredAtClassLevel］
- [ ] `@Transactional` を付けたメソッドを public にする。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.transactionalMethodsArePublicApplicationMethods］
- [ ] jOOQ の API と生成型を使わない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.databaseTechnologyApisAreOnlyUsedByPersistenceAdapters］
- [ ] Presentation と Infrastructure に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.dependenciesPointInward］
- [ ] package-private の class にし、依存は Repository だけにする。［自分で点検］
- [ ] 集約を標準型の値でルートの record に変換し、状態を変えない。［自分で点検］
- [ ] 並び順の項目名と enum の対応を `default` のない `switch` 式一つに書き、`valueOf` で引かない。［自分で点検］
- [ ] クラス、フィールド、コンストラクタに Javadoc を書く。［自分で点検］
- [ ] `@ApplicationModuleTest` で `<Feature>Queries` を通したテストを書く。［自分で点検］
- [ ] `application` のパッケージに `@NullMarked` の `package-info.java` がある。［Error Prone で検査：RequireExplicitNullMarking］

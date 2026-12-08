---
type: Convention
title: クラスの役割：Repository
description: domain.model に置く集約の Repository インタフェースの定義、置き場所と命名、必須の記述（新規の add、更新の update、物理削除の delete）、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。集約を保存し取り出すインタフェースを作るとき、Repository にメソッドを足すときに読む。
tags: [convention, backend, class-role]
---

# クラスの役割：Repository

`<Aggregate>Repository` は、集約ルートを保存し、取り出すインタフェースであり、`domain.model` に置く。
集約ルートごとに一つ作り、メソッドはドメインの語彙で名付ける。
保存は、新しい集約の `add` と、既存の集約の `update` に分ける。
実装は `infrastructure.persistence` の `Jooq<Aggregate>Repository` が持つ。
役割の決定理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に示す。

## 定義

Domain と Application は、DB の技術に依存せずに集約を保存し、取り出す必要がある。
**`<Aggregate>Repository`** は、そのための操作を集約の語彙で定めるインタフェースである。
インタフェースを Domain に置き、実装を Infrastructure に置くことで、依存は内向きに保たれる。

Repository は、集約ルート（[集約](aggregate.md)）だけを扱う。
集約の中の [Entity](entity.md) は、集約ルートと一緒に保存し、取り出す。

Repository は、テーブルごとの DAO ではない。
SQL、テーブル、列の都合はインタフェースに出さない。

`<UseCase>CommandHandler`、`<Feature>QueryService`、[Domain Service](domain-service.md) が Repository を使う。
Presentation は Repository を使わない。

## 置き場所と命名

- 集約と同じ `com.example.demo.<feature>.domain.model` に置く。
- 名前は集約ルートの名前に `Repository` を付ける（`TenantRepository`）。
- 1件の取り出しは `findById`、条件での取り出しは `findBy<条件>`、件数は `count<条件>`、新しい ID の採番は `nextId`、新しい集約の保存は `add`、既存の集約の保存は `update` にする。
  条件の名前は業務の語にする（`findByUser`、`findByIdentity`）。
- 実装は `infrastructure.persistence` の `Jooq<Aggregate>Repository` にする（`JooqTenantRepository`）。

## 必須の記述

- `public interface` にし、アノテーションを付けない。
- 引数と戻り値は、集約ルート、値オブジェクト、Java の標準型にする。
- 主キーが UUID のテーブルの集約だけが、新しい集約の ID を `<Aggregate>Id nextId()` で採番する。
  実装は `infrastructure.persistence` の `Jooq<Aggregate>Repository` に置き、DB の DEFAULT では採番しない（[PostgreSQLの主キー](../../database/postgresql-primary-keys.md#uuidの採番)）。
- 1件の取り出しは `Optional<集約ルート>` を、複数の取り出しは `List<集約ルート>` を返す。
- 新しい集約の保存は `void add(集約ルート)` に、既存の集約の保存は `void update(集約ルート)` にする。
  同じ集約の 2 回目の保存を例外にせず処理済みとして終える集約（同じイベントの 2 回目の配信で保存する記録など）は、`add` が保存したかを `boolean` で返してよい。
  その `add` は、保存しなかった場合を `@return` に書く。名前は `add` のまま変えない。`TableWriterArchTest` が `add` の名前で書き込みの入口を見分けるためである。
  新規と更新を一つの `save` にしない。
- `update` は、[PostgreSQL の排他制御](../../database/postgresql-concurrency-control.md)の楽観的ロックで保存する。
  集約の行がなければ `shared.failure` の `NotFoundException` を、更新の時点の行の `lock_no` が集約の `lockNo()` と違うか `lock_timeout` までに行のロックを取れなければ `shared.concurrency` の `ConflictException` を投げる。
  この二つの例外は、実装が使う `shared` の `TableWriter` が投げる（[jOOQ の Repository](jooq-repository.md)）。
  この二つの例外を、インタフェースの Javadoc に書く。
- 集約の物理削除が要るときは、先に [ADR-054](../../adr/ADR-054-detect-optimistic-lock-conflicts-by-update-count.md) を更新して `TableWriter` に入口を足し、そのうえで `void delete(集約ルート)` を置き、`update` と同じ二つの例外を Javadoc に書く。
  今の `TableWriter` には `delete` の入口がないため、`Jooq*Repository` の `delete` は H3 が検出する。
  期待する版を持つ書き込みは、集約ルートを受け取る `update`（と、入口を足した後の `delete`）に限り、識別子と版を受け取るメソッドを作らない。
- `add`、`update`、`delete` の引数の集約ルートは、`shared.concurrency` の `Versioned` を実装し、引数のない `long lockNo()` を持つ（[集約](aggregate.md)）。
  `TableWriter.update` は `Versioned` の集約ルートを受け取り、`lockNo()` を期待する版にする。
- 書き込み（`add`、`update`、`delete` と、`save` のような別名で集約ルートを受け取るメソッド）を呼べるのは CommandHandler だけである。
  Domain Service、QueryService、別の Repository の実装は、Repository を読み取りにだけ使う。
  保存を、トランザクションとイベントの発行を担う CommandHandler に集めるためである。
  `add` 以外の書き込みには、CommandHandler が集約の `ensureLockNo` で画面の版を比べてから保存する流れを、迂回させない目的もある。
  ArchUnit が呼び出し元を検査するのは `add` 以外の書き込みだけであり、`add` の呼び出し元は自分で点検する。
- インタフェースと各メソッドに Javadoc を書く。
- パッケージの `package-info.java` は集約と共有する。

## 依存してよい型、してはいけない型

- **依存してよい型**：`java.lang..`、`java.util..`、`java.math..`、`java.time..` の標準型、`org.jspecify..`、同じ `domain.model` の集約ルート、値オブジェクト、enum、`shared.concurrency` の `ConflictException` と `shared.failure` の `NotFoundException`（Javadoc の `@throws` のため）。
- **依存してはいけない型**：jOOQ の API と生成型（`DSLContext`、`Condition`、生成型の `MTenantRecord`）、Spring の型（`Pageable`、`@Repository`）、JPA と Jackson の型、`application`、モジュールルートの型（参照の結果、検索条件）。

## 最小の例と典型的な例

最小の例は、ID で取り出し、既存のテナントを保存する `TenantRepository` である（`backend/src/main/java/com/example/demo/tenancy/domain/model/TenantRepository.java`）。
テナントを作るユースケースがないため、`nextId` と `add` を持たない。

```java
package com.example.demo.tenancy.domain.model;

import com.example.demo.shared.tenancy.TenantId;
import java.util.Optional;

/** テナントの集約を取り出して保存する。 */
public interface TenantRepository {

  /** テナントを、所属している利用者とともに返す。なければ空を返す。 */
  Optional<Tenant> findById(TenantId id);

  /**
   * テナントの所属の変更を保存する。外した利用者の所属を消し、役割が変わった所属を更新する。
   *
   * @throws com.example.demo.shared.concurrency.ConflictException 読んだ後に、ほかのリクエストがテナントを更新した場合
   */
  void update(Tenant tenant);
}
```

典型的な例は、業務の語の条件で取り出し、新しい集約を保存する `UserRepository` と、テナントの実装の宣言である。

```java
/** 利用者の集約を保存し、取り出す。 */
public interface UserRepository {

  /** IdP の識別に対応づけた利用者を返す。なければ空を返す。 */
  Optional<User> findByIdentity(ExternalIdentity identity);

  /**
   * 新しい利用者を、対応づけた IdP の識別と一緒に保存する。
   *
   * @throws ConflictException 同じ IdP の識別が別の利用者に対応づけてある場合
   */
  void add(User user);
}
```

```java
// com.example.demo.tenancy.infrastructure.persistence.JooqTenantRepository（宣言だけ）
@Repository
class JooqTenantRepository implements TenantRepository {
  // DSLContext と shared の TableWriter を受け取り、jOOQ の列と Tenant の変換もこのクラスに書く。
}
```

## 対応するテスト

インタフェース自体の専用のテストは作らない。
実装の `JooqTenantRepository` を `@DatabaseTest` で、保存してから読み戻す往復で確かめる。
`update` と `delete` の競合と行がない場合は、Repository ごとには確かめず、`shared` の `TableWriterTest` と `TableWriterConcurrencyTest` が確かめる（[jOOQ の Repository](jooq-repository.md) の「対応するテスト」）。
jOOQ の列と集約の変換も、この往復で確かめる。
テストは実装と同じ `com.example.demo.tenancy.infrastructure.persistence` パッケージのテストソースに置く。

`CommonColumns` は、trace と `*_pgm_cd` の束縛がないと登録を失敗させる（[ADR-051](../../adr/ADR-051-bind-pgm-cd-with-scoped-value-and-aspect.md)）。
Spring のテストではどちらもないため、`shared` のテストの補助 `TestCommonColumns` で、時刻と trace ID を固定した共通処理を作り、`*_pgm_cd` を束縛して保存する。

```java
// com.example.demo.tenancy.infrastructure.persistence.JooqTenantRepositoryTest（抜粋）
@Test
@DisplayName("役割の変更と所属の取り外しを保存し、残る所属の行を更新して、テナントのロック番号を進める")
void savesRoleChangeAndRemoval() {
  final UUID tenantId = UUID.randomUUID();
  final String first = joinNewUser(tenantId, ADMIN);
  final String second = joinNewUser(tenantId, MEMBER);
  final String third = joinNewUser(tenantId, MEMBER);
  final Tenant tenant = find(tenantId);
  tenant.changeRole(userId(second), Role.ADMIN);
  tenant.removeMember(userId(third));

  TestCommonColumns.runAs(() -> repository().update(tenant));

  final Tenant saved = find(tenantId);
  assertThat(saved.members())
      .containsExactly(
          new TenantMember(userId(first), Role.ADMIN),
          new TenantMember(userId(second), Role.ADMIN));
  assertThat(saved.lockNo()).isEqualTo(2L);
}
```

ロールバックとコミットの扱いは[バックエンドのDBテスト](../testing-database.md)に従う。

## アンチパターン

- Entity ごとの Repository（`<Aggregate>LineRepository`）を作り、集約の一部だけを保存する。
  集約の不変条件を保ったまま保存できない。
- メソッドを SQL の語彙で名付ける（`selectByStatusNotAndCustomerId`、`insert`、`upsert`）。
- 新規と更新を `save` 一つで兼ねる。
  実装が行の有無で INSERT と UPDATE を選び、他の人が消した集約の更新が新しい行の作成になる。
- 引数や戻り値に jOOQ の Record、`Condition`、Spring の `Pageable` を使う。
- 画面ごとの射影（参照の結果の record）を Repository が返す。
  参照の結果への変換は `<Feature>QueryService` が担う。
- インタフェースを `application` や `infrastructure` に置く。

## 作成時のチェックリスト

- [ ] `domain.model` に置き、許可した型だけに依存する（一覧は [ArchUnit の規則](../architecture-tests.md)）。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.domainModelDependsOnlyOnAllowedTypes］
- [ ] `application` とモジュールルートの型に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.dependenciesPointInward］
- [ ] 集約ルートごとに一つ、`<Aggregate>Repository` の名前で作る。［自分で点検］
- [ ] 主キーが UUID のテーブルの集約では、`nextId()` を持つ。［自分で点検］
- [ ] メソッドはドメインの語彙で名付け、`findById` は `Optional`、複数は `List` を返し、保存は新しい集約の `add` と既存の集約の `update` に分ける。［自分で点検］
- [ ] `update` の Javadoc に、行がないときの `NotFoundException` と、競合したときの `ConflictException` を書く。［自分で点検］
- [ ] `add`、`update`、`delete` は、`Versioned` を実装する集約ルートを一つだけ受け取る。［ArchUnit で検査：TableWriterArchTest.repositoryWritesTakeVersionedAggregates］
- [ ] `add` を CommandHandler だけが呼ぶ。［自分で点検］
- [ ] `add` 以外の書き込みを CommandHandler だけが呼ぶ。［ArchUnit で検査：TableWriterArchTest.onlyCommandHandlersUpdateOrDeleteAggregates］
- [ ] 実装は `infrastructure.persistence` の `Jooq<Aggregate>Repository` にする。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.repositoryImplementationsAreJooqRepositories］
- [ ] Domain の外の実装は `infrastructure` に置く。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.domainInterfacesAreImplementedInInfrastructure］
- [ ] Controller から Repository を使わない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.presentationDoesNotDependOnDomain］
- [ ] インタフェースと各メソッドに Javadoc を書く。［自分で点検］
- [ ] 実装の保存と読み戻しを `@DatabaseTest` で確かめる。［自分で点検］
- [ ] `domain.model` のパッケージに `@NullMarked` の `package-info.java` がある。［Error Prone で検査：RequireExplicitNullMarking］

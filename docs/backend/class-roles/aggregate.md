---
type: Convention
title: クラスの役割：集約
description: domain.model に置く集約（集約ルートのクラス）の定義、置き場所と命名、必須の記述（状態の sealed interface と Kind、遷移と判定の switch、ロック番号と `ensureLockNo`、`kind()` と `restore` の呼び出し元を含む）、依存、例、遷移の表のテスト、アンチパターン、作成時のチェックリストを定める。集約を作るとき、状態や状態を変える操作を足すときに読む。
tags: [convention, backend, class-role]
---

# クラスの役割：集約

集約は業務上の一貫性を保つ単位であり、集約ルートのクラスが状態と不変条件を持つ。
`domain.model` に `public final class` として置き、状態は集約ごとの sealed interface の record で持ち、業務の操作を表すメソッドの `default` のない switch 式だけで変える。
許されない状態遷移では `shared.failure` の `BusinessRuleViolationException` を、不正な引数では `IllegalArgumentException` を、画面から受け取ったロック番号の不一致では `shared.concurrency` の `ConflictException` を投げる。
役割の決定理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に、状態の持ち方の理由は [ADR-147](../../adr/ADR-147-hold-aggregate-state-in-sealed-records.md) に示す。

## 定義

**集約**は、まとめて一貫性を保つ [Entity](entity.md) と[値オブジェクト](value-object.md)の集まりである。
外から参照と変更ができるのは**集約ルート**だけであり、集約ルートのクラス名を集約の名前にする（`Tenant`）。
集約の中の Entity と値（`Tenant` の所属の `TenantMember`）は、集約ルートのメソッドを通してだけ変わる。

集約は、永続化の Record、API の Request と Response、モジュールルートの record を兼ねない。
保存と取り出しは [Repository](repository.md) が担う。

集約の**状態**は、集約ごとに一つの sealed interface（`<Aggregate>State`）と、その中に入れ子にした record（`Draft`、`Closed` など）で表す。
状態ごとのデータ（完了の理由）は、その状態の record の component に持つ。
**状態の種類**（`<Aggregate>State.Kind`）は、同じ sealed interface に入れ子にした enum であり、状態の名前だけを持つ。

今の本番のコードには、状態を持つ集約がない。
この文書の状態の例の集約（`<Aggregate>`）は、次の状態遷移を持つ。

```text
下書き（DRAFT） ──confirm()──> 確定（CONFIRMED） ──close()──> 完了（CLOSED）
下書き（DRAFT） ──confirmAndClose()──> 完了（CLOSED）
```

完了の状態は、完了の理由（`ClosingReason`）を持つ。
`isConfirmed()` は、確定と完了のときに `true` を返す。
明細の数量の変更（`changeLineQuantity`）は、下書きのときだけできる（[Entity](entity.md)）。

集約ルートは、[PostgreSQL の共通カラム](../../database/postgresql-common-columns.md)の `lock_no` を `lockNo` として持つ。
`lockNo` は、[PostgreSQL の排他制御](../../database/postgresql-concurrency-control.md)の楽観的ロックで、画面が読んだ集約と保存済みの集約が同じ版であることを確かめるための値である。
業務の判定には使わない。

## 置き場所と命名

- `com.example.demo.<feature>.domain.model` に置く。
- 名前は集約ルートを表すユビキタス言語の名詞にする（`Tenant`）。
  `TenantEntity`、`TenantModel`、`TenantAggregate` にしない。
- 状態の sealed interface は、状態を表す名詞にする（`<Aggregate>State`）。
  状態の record は状態の名前にし（`Draft`、`Closed`）、`Kind` の定数は record の名前を大文字のスネークケースにする（`Draft` は `DRAFT`、`OnHold` は `ON_HOLD`）。
- 新規作成は業務の動詞の static メソッドにし（`<Aggregate>.draft`）、保存済みの状態は `Tenant.restore` のように `restore` で作る。
- 更新の競合を表す例外は集約ごとに作らず、`shared.concurrency` の `ConflictException` を使う。
- 状態を変えるメソッドは業務の動詞にし（`changeRole`、`removeMember`、`confirm`）、アクセサは `get` を付けず record と同じ形（`id()`、`state()`）にする。
  状態を問うメソッドは `is` で始める（`isConfirmed`）。
- 新しく足す、許さない状態を拒む失敗の理由は、拒む条件を表す名前にする（完了にできない状態なら `NOT_CLOSABLE`）。
  許す状態の名前（`NOT_CONFIRMED`）にすると、許す状態を足したときに名前が拒む条件と食い違う。
  既存の理由の名前は API の problem type（`TenantFailure.LAST_ADMIN` なら `/problems/tenancy/last-admin`）になっているため、名前を変えない（[ADR-147](../../adr/ADR-147-hold-aggregate-state-in-sealed-records.md)）。

## 必須の記述

### 集約ルート

- `public final class` にし、アノテーションを付けない。
  コンストラクタは private にし、`draft` のような作成の static メソッドと `restore` から呼ぶ。
- 生成時に決まる値は `private final` フィールドにし、変わる値（`Tenant` の `members`、状態の `state`）だけを final でないフィールドにする。
- ロック番号は `private final long lockNo` に持ち、`restore` の最後の引数で受け取る。
  作成の static メソッドは、INSERT で登録する値と同じ `1` にする。
  集約ルートは `shared.concurrency` の `Versioned` を実装し、`lockNo()` で返す。`TableWriter.update` が集約ルートをこの型で受け取る。
- 画面から受け取ったロック番号を比べる public メソッド `ensureLockNo(ExpectedLockNo expectedLockNo)` を置き、違えば `ConflictException` を投げる。
  引数を `long` にしない。`long` のオーバーロードがあると、CommandHandler の検査（`commandHandlersEnsureScreenLockNo`）を満たせない。
  CommandHandler が DB から読み直した集約の `lockNo` を `ensureLockNo` が画面の値と比べ、Repository の `update` が集約ルートを `shared` の `TableWriter.update` に渡して更新の時点の行の値と比べる（[jOOQ の Repository](jooq-repository.md)、[ADR-054](../../adr/ADR-054-detect-optimistic-lock-conflicts-by-update-count.md)）。
- setter を作らず、子の Entity のリストは `List.copyOf` で保持する。
- 他の集約は識別子（`UserId`）で持ち、現在時刻は引数の `Instant` で受け取る。
- 例外のメッセージは英語にし、対象の識別子を `tenantId=...` の形で含める。
  状態は record の単純名（`state.getClass().getSimpleName()`）で書き、状態の record が持つ値をメッセージに出さない。
- クラス、フィールド、public メソッドに Javadoc を書く。
- `domain.model` のパッケージに `@NullMarked` を宣言する `package-info.java` を置く。

### 状態と状態の種類

- 状態は、集約ごとに一つの `public sealed interface` と、その中に入れ子にした record で表す。
  データのない状態も空の record（`record Draft() implements <Aggregate>State {}`）にし、状態を enum で表さない。
- 集約ルートは、状態を `private` の一つのフィールド（`state`）に持つ。
  作ったあと状態を変えない集約では、このフィールドを final にする。
- 状態ごとのデータは、その状態の record の component にする（`Closed(ClosingReason reason)`）。
  どの状態にもある値（ID、明細、ロック番号）は、集約ルートのフィールドにする。
- `domain.model` のフィールドと record の component に `@Nullable` を付けない。
  状態によってない値は、その値を持つ状態の record にだけ置く。
- 状態の種類は、状態の sealed interface に入れ子にした `enum Kind` にする。
  record から種類への対応は、sealed interface の default メソッド `kind()` の switch 式一つに書き、状態の record にはメソッドを書かない。
- `Kind` の定数の名前は、DB の状態の列の値と API の状態の文字列にそのまま使う。

### 遷移と判定

- 状態の遷移は、集約ルートの操作のメソッドの中の `state = switch (state) { ... };` 一文で書く。
- 状態を変えない判定（`isConfirmed()`）と、状態で許すかが決まる状態以外の値の変更（`changeLineQuantity`）も、状態の switch で書く。
  他モジュールが[参照の結果](query-result.md)の意味の項目で分岐に使う状態の意味（確定か）も、この判定のメソッドで返す（[ADR-075](../../adr/ADR-075-return-state-meaning-in-query-results.md)）。
- 状態の switch には `default` を書かず、許さない状態も case に並べて `BusinessRuleViolationException` を投げる。
- `==`、`!=`、`instanceof`、`equals`、`kind()` で状態を判定しない。
  これらの判定は、状態を足しても足し忘れがコンパイルを通る。
- 複数の遷移を組み合わせる業務の操作（確定と完了を一度に行う `confirmAndClose`）は、集約ルートのメソッドにする。
  CommandHandler の側の規則は [CommandHandler](command-handler.md) に示す。

### `kind()` と `restore` を呼ぶ側

- `kind()` を呼ぶのは、Repository の実装と `*QueryService` だけにする。
  どちらも、種類を列の値か API の状態の文字列（`state().kind().name()`）にするためだけに呼び、種類で分岐しない。
- 種類から状態の record を作る `Kind` の switch は、Repository の実装に書く。
  Command で状態の種類を受け取る CommandHandler も、`handle` の中で同じ形の switch で record を作る。
  状態を列と行き来させる例は [jOOQ の Repository](jooq-repository.md) に示す。
- `restore` は組み立てた状態を受け取り、Repository の実装だけが呼ぶ。

失敗の型と HTTP のステータスの対応は、[業務上の失敗の例外](business-exception.md)に従う。

## 依存してよい型、してはいけない型

- **依存してよい型**：`java.lang..`、`java.util..`、`java.math..`、`java.time..` の標準型、`org.jspecify..`、同じ `domain.model` の Entity、値オブジェクト、状態の sealed interface と record、enum、`shared.concurrency` の `ConflictException`、`ExpectedLockNo`、`Versioned`、`shared.failure` の `BusinessRuleViolationException`、`NotFoundException`、`FailureReason`。
- **依存してはいけない型**：Spring、jOOQ、jOOQ の生成型、JPA、Jackson の型、`domain.service`、`application`、モジュールルートの型、他モジュールの型、Repository と外部システムのインタフェース、`Clock`。

## 最小の例と典型的な例

最小の例は、所属の変更で管理者が 1 人以上いることを守る `Tenant` である（`backend/src/main/java/com/example/demo/tenancy/domain/model/Tenant.java` の抜粋）。
`Tenant` は状態を持たないため、状態の例は次の `<Aggregate>State` に示す。

```java
package com.example.demo.tenancy.domain.model;

/**
 * テナントの集約ルート。所属している利用者と役割を持ち、所属の変更を通して、管理者が 1 人以上いることを守る。
 *
 * <p>管理者が 1 人もいないテナントも復元できる。守るのは、管理者を 0 人にする操作の拒否だけである。
 */
public final class Tenant implements Versioned {

  /** テナント ID。 */
  private final TenantId id;

  /** 楽観的ロックのロック番号。所属の変更でも進む。 */
  private final long lockNo;

  /** 所属している利用者。所属した順に並ぶ。 */
  private List<TenantMember> members;

  private Tenant(final TenantId id, final List<TenantMember> members, final long lockNo) {
    this.id = id;
    this.members = List.copyOf(members);
    this.lockNo = lockNo;
  }

  /** 保存済みのテナントを復元する。Repository の実装が使う。 */
  public static Tenant restore(
      final TenantId id, final List<TenantMember> members, final long lockNo) {
    return new Tenant(id, members, lockNo);
  }

  /**
   * 所属している利用者を外す。
   *
   * @param userId 外す利用者
   * @throws NotFoundException 利用者がこのテナントに所属していない場合
   * @throws BusinessRuleViolationException 最後の管理者を外す場合
   */
  public void removeMember(final UserId userId) {
    requireMember(userId);
    replaceMembers(
        userId, members.stream().filter(member -> !member.userId().equals(userId)).toList());
  }

  /**
   * 画面が読んだテナントのロック番号が、保存済みのテナントのロック番号と一致することを確かめる。
   *
   * @throws ConflictException 一致しない場合
   */
  public void ensureLockNo(final ExpectedLockNo expectedLockNo) {
    if (lockNo != expectedLockNo.value()) {
      throw new ConflictException(
          ConflictException.Kind.VERSION,
          String.format(
              Locale.ROOT,
              "lock number mismatch: tenantId=%s, expectedLockNo=%d, lockNo=%d",
              id.value(),
              expectedLockNo.value(),
              lockNo));
    }
  }

  // changeRole、id()、members()、lockNo()、requireMember、replaceMembers、hasAdmin は省略。
  // replaceMembers は業務上の失敗の例外の例にある。
}
```

典型的な例は、状態を持つ集約の状態の sealed interface と、遷移の switch である。
`<Aggregate>Failure` は、拒む条件ごとに `NOT_CONFIRMABLE`、`NOT_CLOSABLE`、`NOT_EDITABLE` の定数を持つ、同じ `domain.model` の enum である（[業務上の失敗の例外](business-exception.md#422-の理由の-enum)）。
`ClosingReason` は、完了の理由の `String value` を持つ同じ `domain.model` の値オブジェクトである。

```java
package com.example.demo.<feature>.domain.model;

/** <集約>の状態。下書きで作り、確定、完了の順に進む。 */
public sealed interface <Aggregate>State {

  /** <集約>の状態の種類。定数の名前を DB の状態の列の値と API の状態の文字列に使う。 */
  enum Kind {
    /** 下書き。 */
    DRAFT,
    /** 確定。 */
    CONFIRMED,
    /** 完了。 */
    CLOSED
  }

  /** 下書き。明細の数量を変えられる。 */
  record Draft() implements <Aggregate>State {}

  /** 確定。 */
  record Confirmed() implements <Aggregate>State {}

  /** 完了。完了の理由を持つ。 */
  record Closed(ClosingReason reason) implements <Aggregate>State {}

  /** 状態の種類を返す。Repository の実装と QueryService だけが呼ぶ。 */
  default Kind kind() {
    return switch (this) {
      case Draft _ -> Kind.DRAFT;
      case Confirmed _ -> Kind.CONFIRMED;
      case Closed _ -> Kind.CLOSED;
    };
  }
}
```

集約ルートは、状態を `private <Aggregate>State state` に持ち、操作のメソッドの状態の switch で変える（抜粋）。
`close` はデータを持つ状態へ遷移し、`confirmAndClose` は二つの遷移を一つの操作にし、`isConfirmed` は状態を変えずに判定する。

```java
/** 下書きの<集約>を作る。 */
public static <Aggregate> draft(final <Aggregate>Id id, final UserId ownerId) {
  return new <Aggregate>(id, ownerId, new Draft(), 1L);
}

/** 確定の<集約>を完了にする。 */
public void close(final ClosingReason reason) {
  state =
      switch (state) {
        case Confirmed _ -> new Closed(reason);
        case Draft _, Closed _ -> throw rejected(<Aggregate>Failure.NOT_CLOSABLE);
      };
}

/** 下書きの<集約>を確定し、そのまま完了にする。 */
public void confirmAndClose(final ClosingReason reason) {
  state =
      switch (state) {
        case Draft _ -> new Closed(reason);
        case Confirmed _, Closed _ -> throw rejected(<Aggregate>Failure.NOT_CONFIRMABLE);
      };
}

/** 確定した<集約>なら true を返す。完了した<集約>も確定している。 */
public boolean isConfirmed() {
  return switch (state) {
    case Confirmed _, Closed _ -> true;
    case Draft _ -> false;
  };
}

/** 状態が許さない操作を拒む例外を作る。状態は record の単純名で書き、状態の record が持つ値をログに出さない。 */
private BusinessRuleViolationException rejected(final <Aggregate>Failure reason) {
  return new BusinessRuleViolationException(
      reason, "rejected " + reason + ": id=" + id.value() + ", status=" + state.getClass().getSimpleName());
}
```

## 対応するテスト

Spring を起動しない JUnit のテストを、集約と同じパッケージのテストソースに置く（`backend/src/test/java/com/example/demo/tenancy/domain/model/TenantTest.java`）。
状態の遷移の表のテストを書き、状態の種類ごとに許す操作を `Kind` の switch 式で返す。
状態を足すと、表の switch がコンパイルで止まる。
テストの集約は、作成の static メソッドの結果から操作を重ねて作り、`restore` で作らない。
`ensureLockNo` は、違うロック番号で `ConflictException` を投げることを確かめる。
Repository の実装のテストでは、すべての状態の種類を保存して読み直し、同じ状態に戻ることを確かめる。
`Kind` と record の取り違え（`CONFIRMED` の列から `Draft` を作る）は、型では止まらず、このテストで止まる。

```java
/** <集約>の状態ごとに、許す操作と許さない操作を検証する。 */
class <Aggregate>Test {

  /** 状態で許すかが決まる<集約>の操作。 */
  private enum Operation {
    CONFIRM,
    CLOSE,
    CONFIRM_AND_CLOSE
  }

  /** 状態の遷移の表。状態の種類ごとに、許す操作を返す。状態を足すと、ここがコンパイルで止まる。 */
  private static Set<Operation> allowedIn(final <Aggregate>State.Kind kind) {
    return switch (kind) {
      case DRAFT -> EnumSet.of(Operation.CONFIRM, Operation.CONFIRM_AND_CLOSE);
      case CONFIRMED -> EnumSet.of(Operation.CLOSE);
      case CLOSED -> EnumSet.noneOf(Operation.class);
    };
  }

  @ParameterizedTest(name = "{0}")
  @EnumSource(<Aggregate>State.Kind.class)
  @DisplayName("遷移の表で許す操作だけができ、許さない操作は状態を変えずに拒む")
  void operationsFollowTransitionTable(final <Aggregate>State.Kind kind) {
    for (final Operation operation : Operation.values()) {
      final <Aggregate> aggregate = aggregateIn(kind);
      final <Aggregate>State before = aggregate.state();
      if (allowedIn(kind).contains(operation)) {
        assertThatCode(() -> action(operation).accept(aggregate))
            .as("%s の %s", kind, operation)
            .doesNotThrowAnyException();
      } else {
        assertThatThrownBy(() -> action(operation).accept(aggregate))
            .as("%s の %s", kind, operation)
            .isInstanceOf(BusinessRuleViolationException.class);
        assertThat(aggregate.state()).as("%s の %s の後の状態", kind, operation).isEqualTo(before);
      }
    }
  }

  // action(Operation) は、操作ごとに集約のメソッドを呼ぶ Consumer を返す switch 式である。
  // aggregateIn(Kind) は、種類ごとに下書きの集約へ重ねる操作を選ぶ switch 式で、その種類の集約を作る。
}
```

## アンチパターン

- setter（`setState`）で状態を書き換える。
  不変条件の検査を通らずに状態が変わる。
- 状態遷移の判定を CommandHandler に書き、集約をデータの入れ物にする。
  [ドメインモデル貧血症](https://www.martinfowler.com/bliki/AnemicDomainModel.html)になり、同じ判定がユースケースごとに重複する。
- 集約の中で Repository、`Clock`、引数なしの `Instant.now()` を使う。
- 他の集約（`User`）をフィールドで持ち、一つの操作で二つの集約を変える。
- `lockNo` を業務の判定に使う、または状態を変える操作で `lockNo` を書き換える。
  `lock_no` を進めるのは Repository の実装の `update` だけである。
- `updated_at` などの共通カラムを集約のフィールドに持つ。
  共通カラムは業務ロジックで参照しない（[PostgreSQL の共通カラム](../../database/postgresql-common-columns.md)）。

## 作成時のチェックリスト

- [ ] `domain.model` に置き、許可した型だけに依存する（一覧は [ArchUnit の規則](../architecture-tests.md)）。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.domainModelDependsOnlyOnAllowedTypes］
- [ ] `domain.service`、`application`、モジュールルートの型に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.dependenciesPointInward］
- [ ] `public final class` にし、private のコンストラクタを `draft` などの業務の動詞の static メソッドと `restore` から呼び、setter を作らない。［自分で点検］
- [ ] 状態を sealed interface と入れ子の record で持ち、状態の種類を入れ子の `enum Kind` にし、record から種類への対応を default メソッド `kind()` の switch 式一つに書く。［自分で点検］
- [ ] `domain.model` に、名前が `Status` か `State` で終わる enum を置かない。［ArchUnit で検査：AggregateStateArchTest.domainModelHasNoStateEnums］
- [ ] 状態の record にメソッドを書かない。［ArchUnit で検査：AggregateStateArchTest.stateRecordsDeclareNoMethods］
- [ ] `domain.model` のフィールドと record の component に `@Nullable` を付けない。［PMD で検査：NoNullableFieldInDomainModel］
- [ ] 遷移と状態による判定を、集約ルートのメソッドの状態の switch で書き、`==`、`!=`、`instanceof`、`equals` で状態を判定しない。［自分で点検］
- [ ] 状態の switch に `default` を書かない。［PMD で検査：NoDefaultInPatternOrEnumSwitch］
- [ ] `kind()` を呼ぶのは Repository の実装と `*QueryService` だけにする。［ArchUnit で検査：AggregateStateArchTest.stateKindIsCalledOnlyByRepositoriesAndQueryServices］
- [ ] `restore` を呼ぶのは Repository の実装だけにする。［ArchUnit で検査：AggregateStateArchTest.aggregateRestoreIsCalledOnlyByRepositories］
- [ ] 複数の遷移を組み合わせる操作を集約ルートのメソッドにする。［自分で点検］
- [ ] 許さない状態では、拒む条件を表す名前の理由を渡した `BusinessRuleViolationException` を投げ、メッセージに識別子と状態の record の単純名を書く。［自分で点検］
- [ ] `private final long lockNo` を `restore` の最後の引数で受け取り、作成の static メソッドで `1` にし、`ensureLockNo(ExpectedLockNo)` で違えば `shared.concurrency` の `ConflictException` を投げる。［自分で点検］
- [ ] 集約ごとの競合の例外を作らず、`lockNo` 以外の共通カラムを集約に持たない。［自分で点検］
- [ ] 他の集約は識別子で持ち、現在時刻は引数で受け取る。［自分で点検］
- [ ] 子の Entity のリストは `List.copyOf` で持ち、変更できないリストで返す。［自分で点検］
- [ ] クラス、フィールド、public メソッドに Javadoc を書く。［自分で点検］
- [ ] 状態の遷移の表のテストを `Kind` の switch 式で書き、Repository の実装のテストで、すべての状態を保存して読み直す。［自分で点検］
- [ ] `domain.model` のパッケージに `@NullMarked` の `package-info.java` を置く。［Error Prone で検査：RequireExplicitNullMarking］

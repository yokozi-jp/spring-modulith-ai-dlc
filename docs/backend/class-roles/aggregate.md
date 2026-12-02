---
type: Convention
title: クラスの役割：集約
description: domain.model に置く集約（集約ルートのクラス）の定義、置き場所と命名、必須の記述（状態の sealed interface と Kind、遷移の switch、ロック番号と `ensureLockNo`、`kind()` と `restore` の呼び出し元を含む）、依存、状態遷移の例、遷移の表のテスト、アンチパターン、作成時のチェックリストを定める。集約を作るとき、状態や状態を変える操作を足すときに読む。
tags: [convention, backend, class-role]
---

# クラスの役割：集約

集約は業務上の一貫性を保つ単位であり、集約ルートのクラスが状態と不変条件を持つ。
`domain.model` に `public final class` として置き、状態は集約ごとの sealed interface の record で持ち、業務の操作を表すメソッドの `default` のない switch 式だけで変える。
許されない状態遷移では `shared.failure` の `BusinessRuleViolationException` を、不正な引数では `IllegalArgumentException` を、画面から受け取ったロック番号の不一致では `shared.concurrency` の `ConflictException` を投げる。
役割の決定理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に、状態の持ち方の理由は [ADR-147](../../adr/ADR-147-hold-aggregate-state-in-sealed-records.md) に示す。

## 定義

**集約**は、まとめて一貫性を保つ [Entity](entity.md) と[値オブジェクト](value-object.md)の集まりである。
外から参照と変更ができるのは**集約ルート**だけであり、集約ルートのクラス名を集約の名前にする（`Order`）。
集約の中の Entity（`OrderLine`）は、集約ルートのメソッドを通してだけ変わる。

集約は、永続化の Record、API の Request と Response、モジュールルートの record を兼ねない。
保存と取り出しは [Repository](repository.md) が担う。

集約の**状態**は、集約ごとに一つの sealed interface（`OrderState`）と、その中に入れ子にした record（`Placed`、`Shipped` など）で表す。
状態ごとのデータ（出荷の追跡番号）は、その状態の record の component に持つ。
**状態の種類**（`OrderState.Kind`）は、同じ sealed interface に入れ子にした enum であり、状態の名前だけを持つ。

注文の集約は、次の状態遷移を持つ。

```text
受付（PLACED） ──confirm()──> 確定（CONFIRMED） ──markPaid()──> 支払い済み（PAID） ──ship()──> 出荷（SHIPPED）
     │                              │
     │                              └──markPaidAndShip()──> 出荷（SHIPPED）
     └──cancel()──> 取消（CANCELLED）
```

取消は受付からだけでき、受付でない注文の `cancel()` は `BusinessRuleViolationException` を投げる。
確定の後は決済が非同期で進み、確定の後の取消には返金が要るため、この例では扱わない（[ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md)）。
`markPaid()` は確定のときだけでき、`isPaid()` は支払い済みと出荷のときに `true` を返す。
出荷の状態は、運送会社の追跡番号（`TrackingNumber`）を持つ。
`markPaidAndShip()` は、確定の注文の支払いを記録して、そのまま出荷にする。
決済は、確定のイベントを受けた `ChargeOrderCommandHandler` が行う（[CommandHandler](command-handler.md)）。
割引の適用（`applyDiscount`）と明細の数量の変更（`changeLineQuantity`）は、受付のときだけできる。

集約ルートは、[PostgreSQL の共通カラム](../../database/postgresql-common-columns.md)の `lock_no` を `lockNo` として持つ。
`lockNo` は、[PostgreSQL の排他制御](../../database/postgresql-concurrency-control.md)の楽観的ロックで、画面が読んだ集約と保存済みの集約が同じ版であることを確かめるための値である。
業務の判定には使わない。

## 置き場所と命名

- `com.example.demo.<feature>.domain.model` に置く。
- 名前は集約ルートを表すユビキタス言語の名詞にする（`Order`）。
  `OrderEntity`、`OrderModel`、`OrderAggregate` にしない。
- 状態の sealed interface は、状態を表す名詞にする（`OrderState`、商品の `SalesState`、決済記録の請求の結果 `ChargeOutcome`）。
  状態の record は状態の名前にし（`Placed`、`Shipped`）、`Kind` の定数は record の名前を大文字のスネークケースにする（`Placed` は `PLACED`、`OnSale` は `ON_SALE`）。
- 新規作成は業務の動詞の static メソッドにし（`Order.place`）、保存済みの状態は `Order.restore` で作る。
- 更新の競合を表す例外は集約ごとに作らず、`shared.concurrency` の `ConflictException` を使う。
- 状態を変えるメソッドは業務の動詞にし（`confirm`、`markPaid`、`ship`、`cancel`、`applyDiscount`、`changeLineQuantity`）、アクセサは `get` を付けず record と同じ形（`id()`、`state()`）にする。
  状態を問うメソッドは `is` で始める（`isPaid`）。
- 許さない状態を拒む失敗の理由は、拒む条件を表す名前にする（取消できない状態なら `NOT_CANCELLABLE`）。
  許す状態の名前（`NOT_PLACED`）にしない。

## 必須の記述

### 集約ルート

- `public final class` にし、アノテーションを付けない。
  コンストラクタは private にし、`place` と `restore` から呼ぶ。
- 生成時に決まる値は `private final` フィールドにし、変わる値（`state`、`discount`）だけを final でないフィールドにする。
  作ったあと状態を変えない集約（決済記録、商品）では、状態のフィールドも final にする。
- どの状態にもある値（ID、明細、割引額、ロック番号）は、集約ルートのフィールドにする。
- ロック番号は `private final long lockNo` に持ち、`restore` の最後の引数で受け取る。
  `place` は、INSERT で登録する値と同じ `1` にする。
  集約ルートは `shared.concurrency` の `Versioned` を実装し、`lockNo()` で返す。`TableWriter.update` が集約ルートをこの型で受け取る。
- 画面から受け取ったロック番号を比べる public メソッド `ensureLockNo(ExpectedLockNo expectedLockNo)` を置き、違えば `ConflictException` を投げる。
  引数を `long` にしない。`long` のオーバーロードがあると、CommandHandler の検査（`commandHandlersEnsureScreenLockNo`）を満たせない。
  CommandHandler が DB から読み直した集約の `lockNo` を `ensureLockNo` が画面の値と比べ、Repository の `update` が集約ルートを `shared` の `TableWriter.update` に渡して更新の時点の行の値と比べる（[jOOQ の Repository](jooq-repository.md)、[ADR-054](../../adr/ADR-054-detect-optimistic-lock-conflicts-by-update-count.md)）。
- setter を作らず、子の Entity のリストは `List.copyOf` で保持する。
- 他の集約は識別子（`CustomerId`）で持ち、現在時刻は引数の `Instant` で受け取る。
- 例外のメッセージは英語にし、対象の識別子を `orderId=...` の形で含める。
- アクセサがフィールド名と同じ名前になるため、クラスに `@SuppressWarnings({"PMD.AvoidFieldNameMatchingMethodName", "PMD.ShortMethodName"})` を理由のコメントと一緒に付ける。
- クラス、フィールド、public メソッドに Javadoc を書く。
- `domain.model` のパッケージに `@NullMarked` を宣言する `package-info.java` を置く。

### 状態と状態の種類

- 状態は、集約ごとに一つの `public sealed interface` と、その中に入れ子にした record で表す。
  データのない状態も空の record（`record Placed() implements OrderState {}`）にし、状態を enum で表さない。
- 集約ルートは、状態を `private` の一つのフィールド（`state`）に持つ。
- 状態ごとのデータは、その状態の record の component にする（`Shipped(TrackingNumber trackingNumber)`）。
- `domain.model` のフィールドと record の component に `@Nullable` を付けない。
  状態によってない値は、その値を持つ状態の record にだけ置く。
- 状態の種類は、状態の sealed interface に入れ子にした `enum Kind` にする。
  record から種類への対応は、sealed interface の default メソッド `kind()` の switch 式一つに書き、状態の record にはメソッドを書かない。
- `Kind` の定数の名前は、DB の状態の列の値と API の状態の文字列にそのまま使う。
- データのない状態だけの sealed interface で、種類から状態を作る switch を Repository の実装と CommandHandler の両方が使うときは、その switch を static メソッド `of(Kind)` 一つに置いてよい（`SalesState.of`）。

### 遷移と判定

- 状態の遷移は、集約ルートの操作のメソッドの中の `state = switch (state) { ... };` 一文で書く。
- 状態を変えない判定（`isPaid()`）と、状態で許すかが決まる状態以外の値の変更（`applyDiscount`）も、状態の switch で書く。
  他モジュールが[参照の結果](query-result.md)の意味の項目で分岐に使う状態の意味（確定か、販売中か）も、`isConfirmed()`、`isOnSale()` のような状態の switch のメソッドで返す（[ADR-075](../../adr/ADR-075-return-state-meaning-in-query-results.md)）。
- 状態の switch には `default` を書かず、許さない状態も case に並べて `BusinessRuleViolationException` を投げる。
- `==`、`!=`、`instanceof`、`equals`、`kind()` で状態を判定しない。
- 複数の遷移を組み合わせる業務の操作（支払いの記録と出荷を一度に行う `markPaidAndShip`）は、集約ルートのメソッドにする。
  CommandHandler は、同じ集約の状態を変えるメソッドを一回だけ呼ぶ。

### `kind()` と `restore` を呼ぶ側

- `kind()` を呼ぶのは、Repository の実装と `*QueryService` だけにする。
  どちらも、種類を列の値か API の状態の文字列（`state().kind().name()`）にするためだけに呼び、種類で分岐しない。
- Repository の実装は、状態を列に書くときに record パターンの switch で状態のデータを取り出し、列から状態を戻すときに `Kind` の switch で record を作る（例は「最小の例と典型的な例」と [jOOQ の Repository](jooq-repository.md)）。
- `restore` は組み立てた状態を受け取り、Repository の実装だけが呼ぶ。

業務上の失敗は[業務上の失敗の例外](business-exception.md)の型で投げ、`ApiExceptionHandler` が `NotFoundException` を 404 に、`BusinessRuleViolationException` を 422 に、`ConflictException` を 409 にする（[ADR-062](../../adr/ADR-062-map-business-exceptions-to-404-409-422.md)）。
不正な引数の `IllegalArgumentException` はプログラムの誤りとして 500 になる。
ステータスコードの使い分けは[HTTPステータスコードの選択](../../web-api/status-codes.md)に、API のエラー契約は [ADR-013](../../adr/ADR-013-standardize-http-api-contracts.md) に従う。

## 依存してよい型、してはいけない型

- **依存してよい型**：`java.lang..`、`java.util..`、`java.math..`、`java.time..` の標準型、`org.jspecify..`、同じ `domain.model` の Entity、値オブジェクト、状態の sealed interface と record、enum、`shared.concurrency` の `ConflictException`、`ExpectedLockNo`、`Versioned`、`shared.failure` の `BusinessRuleViolationException`、`NotFoundException`、`FailureReason`。
- **依存してはいけない型**：Spring、jOOQ、jOOQ の生成型、JPA、Jackson の型、`domain.service`、`application`、モジュールルートの型、他モジュールの型、Repository と外部システムのインタフェース、`Clock`。

## 最小の例と典型的な例

最小の例は、注文の状態の `OrderState` と、注文を受け付けて確定するまでの `Order` である。
`TrackingNumber` は、追跡番号の `String value` を持つ同じ `domain.model` の値オブジェクトである。

```java
package com.example.demo.ordering.domain.model;

/** 注文の状態。受付で作り、確定、支払い済み、出荷の順に進むか、受付から取消にする。 */
public sealed interface OrderState {

  /** 注文の状態の種類。定数の名前を DB の状態の列の値と API の状態の文字列に使う。 */
  enum Kind {
    /** 受付。 */
    PLACED,
    /** 確定。 */
    CONFIRMED,
    /** 支払い済み。 */
    PAID,
    /** 出荷。 */
    SHIPPED,
    /** 取消。 */
    CANCELLED
  }

  /** 受付。明細の数量と割引を変えられる。 */
  record Placed() implements OrderState {}

  /** 確定。 */
  record Confirmed() implements OrderState {}

  /** 支払い済み。 */
  record Paid() implements OrderState {}

  /** 出荷。運送会社の追跡番号を持つ。 */
  record Shipped(TrackingNumber trackingNumber) implements OrderState {}

  /** 取消。 */
  record Cancelled() implements OrderState {}

  /** 状態の種類を返す。Repository の実装と QueryService だけが呼ぶ。 */
  default Kind kind() {
    return switch (this) {
      case Placed _ -> Kind.PLACED;
      case Confirmed _ -> Kind.CONFIRMED;
      case Paid _ -> Kind.PAID;
      case Shipped _ -> Kind.SHIPPED;
      case Cancelled _ -> Kind.CANCELLED;
    };
  }
}
```

`OrderFailure` は、拒む条件ごとに `NOT_CONFIRMABLE`、`NOT_PAYABLE`、`NOT_SHIPPABLE`、`NOT_CANCELLABLE`、`NOT_EDITABLE` の定数を持つ、同じ `domain.model` の enum である（[業務上の失敗の例外](business-exception.md#422-の理由の-enum)）。

```java
package com.example.demo.ordering.domain.model;

/** 注文の集約ルート。 */
// record と同じ形のアクセサ（id() など）にそろえるため、フィールド名と同名の短いメソッドを許す。
@SuppressWarnings({"PMD.AvoidFieldNameMatchingMethodName", "PMD.ShortMethodName"})
public final class Order implements Versioned {

  /** 注文 ID。 */
  private final OrderId id;

  /** 注文した顧客。 */
  private final CustomerId customerId;

  /** 注文の明細。 */
  private final List<OrderLine> lines;

  /** 受け付けた時刻。 */
  private final Instant placedAt;

  /** 楽観的ロックのロック番号。 */
  private final long lockNo;

  /** 注文の状態。 */
  private OrderState state;

  /** 割引額。 */
  private Money discount;

  /** 明細が空でないことを確かめて状態を持つ。 */
  private Order(
      final OrderId id,
      final CustomerId customerId,
      final OrderState state,
      final List<OrderLine> lines,
      final Money discount,
      final Instant placedAt,
      final long lockNo) {
    if (lines.isEmpty()) {
      throw new IllegalArgumentException("order lines must not be empty: orderId=" + id.value());
    }
    this.id = id;
    this.customerId = customerId;
    this.state = state;
    this.lines = List.copyOf(lines);
    this.discount = discount;
    this.placedAt = placedAt;
    this.lockNo = lockNo;
  }

  /** 注文を受け付ける。 */
  public static Order place(
      final OrderId id,
      final CustomerId customerId,
      final List<OrderLine> lines,
      final Instant placedAt) {
    return new Order(id, customerId, new Placed(), lines, Money.ZERO, placedAt, 1L);
  }

  /** 受付の注文を確定する。 */
  public void confirm() {
    state =
        switch (state) {
          case Placed _ -> new Confirmed();
          case Confirmed _, Paid _, Shipped _, Cancelled _ ->
              throw rejected(OrderFailure.NOT_CONFIRMABLE);
        };
  }

  /** 注文 ID を返す。 */
  public OrderId id() {
    return id;
  }

  // customerId()、state()、discount()、placedAt() も同じ形で返し、lines() は List.copyOf(lines) を返す。
  // lockNo() は Versioned のメソッドとして @Override を付けて返す。

  /** 状態が許さない操作を拒む例外を作る。 */
  private BusinessRuleViolationException rejected(final OrderFailure reason) {
    return new BusinessRuleViolationException(
        reason, "order rejected " + reason + ": orderId=" + id.value() + ", state=" + state);
  }
}
```

典型的な例は、残りの操作を足した `Order` である（抜粋）。
明細の数量を変える `changeLineQuantity` は [Entity](entity.md) の例に示す。

```java
/** 保存済みの注文を復元する。Repository の実装だけが呼ぶ。 */
public static Order restore(
    final OrderId id,
    final CustomerId customerId,
    final OrderState state,
    final List<OrderLine> lines,
    final Money discount,
    final Instant placedAt,
    final long lockNo) {
  return new Order(id, customerId, state, lines, discount, placedAt, lockNo);
}

/** 画面が読んだ注文のロック番号が、保存済みの注文のロック番号と一致することを確かめる。 */
public void ensureLockNo(final ExpectedLockNo expectedLockNo) {
  if (lockNo != expectedLockNo.value()) {
    throw new ConflictException(
        ConflictException.Kind.VERSION,
        "order was updated by another request: orderId=" + id.value());
  }
}

/** 確定の注文の支払いを記録する。 */
public void markPaid() {
  state =
      switch (state) {
        case Confirmed _ -> new Paid();
        case Placed _, Paid _, Shipped _, Cancelled _ -> throw rejected(OrderFailure.NOT_PAYABLE);
      };
}

/** 支払い済みの注文を出荷する。 */
public void ship(final TrackingNumber trackingNumber) {
  state =
      switch (state) {
        case Paid _ -> new Shipped(trackingNumber);
        case Placed _, Confirmed _, Shipped _, Cancelled _ ->
            throw rejected(OrderFailure.NOT_SHIPPABLE);
      };
}

/** 確定の注文の支払いを記録し、そのまま出荷する。 */
public void markPaidAndShip(final TrackingNumber trackingNumber) {
  state =
      switch (state) {
        case Confirmed _ -> new Shipped(trackingNumber);
        case Placed _, Paid _, Shipped _, Cancelled _ -> throw rejected(OrderFailure.NOT_PAYABLE);
      };
}

/** 代金を支払い済みかを返す。支払い済みと出荷の注文で true を返す。 */
public boolean isPaid() {
  return switch (state) {
    case Paid _, Shipped _ -> true;
    case Placed _, Confirmed _, Cancelled _ -> false;
  };
}

// isConfirmed() も同じ形で書き、確定、支払い済み、出荷の注文で true を返す。

/** 受付の注文を取り消す。 */
public void cancel() {
  state =
      switch (state) {
        case Placed _ -> new Cancelled();
        case Confirmed _, Paid _, Shipped _, Cancelled _ ->
            throw rejected(OrderFailure.NOT_CANCELLABLE);
      };
}

/** 受付の注文に、小計を超えない割引を適用する。 */
public void applyDiscount(final Money discount) {
  this.discount =
      switch (state) {
        case Placed _ -> requireWithinSubtotal(discount);
        case Confirmed _, Paid _, Shipped _, Cancelled _ ->
            throw rejected(OrderFailure.NOT_EDITABLE);
      };
}

/** 明細の小計の合計を返す。 */
public Money subtotal() {
  return lines.stream().map(OrderLine::subtotal).reduce(Money.ZERO, Money::plus);
}

/** 小計から割引額を引いた合計を返す。 */
public Money total() {
  return subtotal().minus(discount);
}

/** 小計を超える割引を拒む。 */
private Money requireWithinSubtotal(final Money discount) {
  if (discount.amount().compareTo(subtotal().amount()) > 0) {
    throw new IllegalArgumentException("discount exceeds subtotal: orderId=" + id.value());
  }
  return discount;
}
```

Repository の実装は、状態を次の二つの switch で列と行き来させる（`JooqOrderRepository` の抜粋）。
書くときは、状態の列に `order.state().kind().name()` を、追跡番号の列に `trackingNumberValue(order.state())` を渡す。
読むときは、二つの列を `state` で `OrderState` にしてから `Order.restore` に渡す（[jOOQ の Repository](jooq-repository.md)の `selectOrders`）。

```java
/** 追跡番号の列の値。出荷でない状態は空文字にする。 */
private static String trackingNumberValue(final OrderState state) {
  return switch (state) {
    case Shipped(TrackingNumber trackingNumber) -> trackingNumber.value();
    case Placed _, Confirmed _, Paid _, Cancelled _ -> "";
  };
}

/** 状態の列の種類と追跡番号の列から、注文の状態を作る。 */
private static OrderState state(final OrderState.Kind kind, final String trackingNumber) {
  return switch (kind) {
    case PLACED -> new Placed();
    case CONFIRMED -> new Confirmed();
    case PAID -> new Paid();
    case SHIPPED -> new Shipped(new TrackingNumber(trackingNumber));
    case CANCELLED -> new Cancelled();
  };
}
```

空文字は、文字列の列を NOT NULL にして既定値を空文字にする規約による（[PostgreSQLのデータ型](../../database/postgresql-data-types.md#文字列の既定値)）。

## 対応するテスト

Spring を起動しない JUnit のテストを、集約と同じパッケージのテストソースに置く（`backend/src/test/java/com/example/demo/ordering/domain/model/OrderTest.java`）。
状態の遷移の表のテストを書き、状態の種類ごとに許す操作を `Kind` の switch 式で返す。
状態を足すと、表の switch がコンパイルで止まる。
テストの注文は、受付の注文から操作を重ねて作り、`restore` で作らない。
`ensureLockNo` は、違うロック番号で `ConflictException` を投げることを確かめる。
Repository の実装のテストでは、すべての状態の種類を保存して読み直し、同じ状態に戻ることを確かめる。
`Kind` と record の取り違え（`CONFIRMED` の列から `Cancelled` を作る）は、型では止まらず、このテストで止まる。

```java
/** 注文の状態ごとに、許す操作と許さない操作を検証する。 */
class OrderTest {

  /** 状態で許すかが決まる注文の操作。 */
  private enum Operation {
    CONFIRM,
    MARK_PAID,
    SHIP,
    MARK_PAID_AND_SHIP,
    CANCEL,
    APPLY_DISCOUNT
  }

  /** 状態の遷移の表。状態の種類ごとに、許す操作を返す。状態を足すと、ここがコンパイルで止まる。 */
  private static Set<Operation> allowedIn(final OrderState.Kind kind) {
    return switch (kind) {
      case PLACED -> EnumSet.of(Operation.CONFIRM, Operation.CANCEL, Operation.APPLY_DISCOUNT);
      case CONFIRMED -> EnumSet.of(Operation.MARK_PAID, Operation.MARK_PAID_AND_SHIP);
      case PAID -> EnumSet.of(Operation.SHIP);
      case SHIPPED, CANCELLED -> EnumSet.noneOf(Operation.class);
    };
  }

  @ParameterizedTest(name = "{0}")
  @EnumSource(OrderState.Kind.class)
  @DisplayName("遷移の表で許す操作だけができ、許さない操作は状態を変えずに拒む")
  void operationsFollowTransitionTable(final OrderState.Kind kind) {
    for (final Operation operation : Operation.values()) {
      final Order order = orderIn(kind);
      final OrderState before = order.state();
      if (allowedIn(kind).contains(operation)) {
        assertThatCode(() -> action(operation).accept(order))
            .as("%s の %s", kind, operation)
            .doesNotThrowAnyException();
      } else {
        assertThatThrownBy(() -> action(operation).accept(order))
            .as("%s の %s", kind, operation)
            .isInstanceOf(BusinessRuleViolationException.class);
        assertThat(order.state()).as("%s の %s の後の状態", kind, operation).isEqualTo(before);
      }
    }
  }

  // action(Operation) は、操作ごとに Order のメソッドを呼ぶ Consumer<Order> を返す switch 式である。
  // orderIn(Kind) は、種類ごとに受付の注文へ重ねる操作を選ぶ switch 式で、その種類の注文を作る。
}
```

## アンチパターン

- 状態を enum のフィールド（`private Status status`）で持つ。
  状態ごとのデータを置く場所がなく、`@Nullable` のフィールドが並ぶ。
- 状態ごとのデータを、集約ルートの `@Nullable` のフィールドで持つ（`private @Nullable TrackingNumber trackingNumber`）。
  どの状態で値があるかを型で縛れない。
- 状態を `kind()`、`==`、`instanceof`、`equals` で判定する（`state.kind() == OrderState.Kind.PLACED`、`state instanceof Placed`）。
  状態を足しても、判定の足し忘れがコンパイルを通る。
- 状態の switch に `default` を書く。
  状態を足しても、新しい状態を黙って受ける。
- CommandHandler で、同じ集約の状態を変えるメソッドを続けて呼ぶ（`order.markPaid(); order.ship(trackingNumber);`）。
  組み合わせの手順が集約の外に出て、ユースケースごとに重複する。
- 許さない状態を拒む失敗の理由に、許す状態の名前を付ける（`NOT_PLACED`）。
  許す状態を足すと、名前が拒む条件と食い違う。
- setter（`setState`）で状態を書き換える。
  不変条件の検査を通らずに状態が変わる。
- 状態遷移の判定を CommandHandler に書き、集約をデータの入れ物にする。
  [ドメインモデル貧血症](https://www.martinfowler.com/bliki/AnemicDomainModel.html)になり、同じ判定がユースケースごとに重複する。
- 集約の中で Repository、`Clock`、引数なしの `Instant.now()` を使う。
- 他の集約（`Customer`）をフィールドで持ち、一つの操作で二つの集約を変える。
- `lockNo` を業務の判定に使う、または状態を変える操作で `lockNo` を書き換える。
  `lock_no` を進めるのは Repository の実装の `update` だけである。
- `updated_at` などの共通カラムを集約のフィールドに持つ。
  共通カラムは業務ロジックで参照しない（[PostgreSQL の共通カラム](../../database/postgresql-common-columns.md)）。

## 作成時のチェックリスト

- [ ] `domain.model` に置き、許可した型だけに依存する（一覧は [ArchUnit の規則](../architecture-tests.md)）。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.domainModelDependsOnlyOnAllowedTypes］
- [ ] `domain.service`、`application`、モジュールルートの型に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.dependenciesPointInward］
- [ ] `public final class` にし、private のコンストラクタを `place` などの業務の動詞の static メソッドと `restore` から呼ぶ。［自分で点検］
- [ ] setter を作らず、状態は業務の操作のメソッドだけで変える。［自分で点検］
- [ ] 状態を sealed interface と入れ子の record で持ち、データのない状態も空の record にする。`domain.model` に、名前が `Status` か `State` で終わる enum を置かない。［ArchUnit で検査：AggregateStateArchTest.domainModelHasNoStateEnums］
- [ ] 状態の種類を入れ子の `enum Kind` にし、record から種類への対応を default メソッド `kind()` の switch 式一つに書く。［自分で点検］
- [ ] `domain.model` のフィールドと record の component に `@Nullable` を付けない。`task be-lint` の PMD の規則 `NoNullableFieldInDomainModel` が止める。［自分で点検］
- [ ] 遷移と状態による判定を、集約ルートのメソッドの状態の switch で書き、`==`、`!=`、`instanceof`、`equals`、`kind()` で状態を判定しない。［自分で点検］
- [ ] 状態の switch に `default` を書かない。`task be-lint` の PMD の規則 `NoDefaultInPatternOrEnumSwitch` が止める。［自分で点検］
- [ ] `kind()` を呼ぶのは Repository の実装と `*QueryService` だけにする。［ArchUnit で検査：AggregateStateArchTest.stateKindIsCalledOnlyByRepositoriesAndQueryServices］
- [ ] `restore` を呼ぶのは Repository の実装だけにする。［ArchUnit で検査：AggregateStateArchTest.aggregateRestoreIsCalledOnlyByRepositories］
- [ ] 複数の遷移を組み合わせる操作を集約ルートのメソッドにする。［自分で点検］
- [ ] 許されない状態遷移で、拒む条件を表す名前の `FailureReason` の enum の定数を渡した `BusinessRuleViolationException` を、不正な引数で `IllegalArgumentException` を投げ、メッセージに識別子を含める。［自分で点検］
- [ ] `private final long lockNo` を `restore` の最後の引数で受け取り、`place` で `1` にし、`ensureLockNo(ExpectedLockNo)` で違えば `shared.concurrency` の `ConflictException` を投げる。［自分で点検］
- [ ] 集約ごとの競合の例外を作らない。［自分で点検］
- [ ] `lockNo` 以外の共通カラムを集約に持たない。［自分で点検］
- [ ] 他の集約は識別子で持ち、現在時刻は引数で受け取る。［自分で点検］
- [ ] 子の Entity のリストは `List.copyOf` で持ち、変更できないリストで返す。［自分で点検］
- [ ] アクセサの `@SuppressWarnings` に理由のコメントを付け、クラス、フィールド、public メソッドに Javadoc を書く。［自分で点検］
- [ ] 業務上の失敗は[業務上の失敗の例外](business-exception.md)の型で投げる。［自分で点検］
- [ ] 状態の遷移の表のテストを `Kind` の switch 式で書き、Repository の実装のテストで、すべての状態を保存して読み直す。［自分で点検］
- [ ] `domain.model` のパッケージに `@NullMarked` の `package-info.java` を置く。［Error Prone で検査：RequireExplicitNullMarking］

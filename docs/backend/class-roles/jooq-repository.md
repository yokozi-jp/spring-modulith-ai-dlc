---
type: Convention
title: クラスの役割：jOOQ の Repository
description: infrastructure.persistence に置き、domain.model の Repository を jOOQ で実装し、jOOQ と集約の変換も持つクラスの定義、置き場所と命名、必須の記述（@Repository、DSLContext、convertFrom、multiset、Records.mapping、add、update、delete、shared の TableWriter による楽観的ロック、shared の共通カラムの処理）、並び順の許可リスト、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。Repository を jOOQ で実装するとき、SQL や列を足すとき、並び順を受け取る取り出しを書くときに読む。
tags: [convention, backend, class-role]
---

# クラスの役割：jOOQ の Repository

`Jooq<Aggregate>Repository` は、`domain.model` の `<Aggregate>Repository` を jOOQ で実装するクラスであり、`infrastructure.persistence` に package-private で置いて `@Repository` を付ける。
jOOQ と集約の変換もこのクラスに書き、読み取りは `convertFrom`、`multiset`、`Records.mapping` で列の数と型をコンパイルで検査しながら集約にする。
書き込みは `add` と `update` に分け、INSERT と UPDATE は `shared` の `TableWriter` で書く。
集約の形を `AggregateTable` と `ChildTable` で一度だけ宣言し、保存のたびにルートの列の値と子の全行を渡す。
共通カラム、内部の主キーの受け取り、版の比較、子の差分、`23505` と `55P03` の `ConflictException` への変換は `TableWriter` が持ち、Repository は業務の列の値だけを渡す。
役割の決定理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に示す。

## 定義

Domain の [Repository](repository.md) のインタフェースには、DB の技術による実装が要る。
**jOOQ の Repository**（`Jooq<Aggregate>Repository`）は、集約の保存と取り出しを、jOOQ の SQL で実装するクラスである。
新しい集約の `add`、既存の集約の `update`、取り出しの SQL で、集約ルートと子の [Entity](entity.md) を一緒に読み書きする。

テーブルの行の形と集約の形は一致しないため、jOOQ の Repository はその変換も持つ。
読み取りでは、`select` に並べた列を `Field.convertFrom` で[値オブジェクト](value-object.md)に変え、`Records.mapping` で集約の static メソッドと Entity のコンストラクタに渡す。
列の数や型が引数と合わないと、コンパイルが失敗する。
変換のための別のクラスは作らない。

`update` は、[PostgreSQL の排他制御](../../database/postgresql-concurrency-control.md)の楽観的ロックに従う。
集約ルート（`shared.concurrency` の `Versioned`）を `TableWriter.update` に渡し、版の条件、版の設定、件数の判定は `TableWriter` に任せる。
`TableWriter` が集約ルートの `lockNo()` を期待する版にするため、Repository は版の数値を取り出さない。
集約の `lockNo()` は、CommandHandler が画面から受け取った値と比べ済みである（[CommandHandler](command-handler.md)）。
CommandHandler は画面の値と読んだ値を比べ、UPDATE の条件は読んだ値と更新の時点の行の値を比べる。
この二つの比較で、更新の時点の行の `lock_no` と画面から受け取った値が一致することを確かめる。

jOOQ の Repository はトランザクションを開かない。
トランザクションは、呼び出す CommandHandler と QueryService が開く。

jOOQ の Repository は業務規則を持たない。
状態の判定は[集約](aggregate.md)が、値の検証は値オブジェクトと `Order.restore` が担う。

## 置き場所と命名

- `com.example.demo.<feature>.infrastructure.persistence` に置く。
- 名前は `Jooq` と集約の名前と `Repository` をつなげる（`JooqOrderRepository`）。
- 集約を読む SQL の列の選択と変換を置く private メソッドは、`select` に集約の名前の複数形を付ける（`selectOrders`）。
- jOOQ の生成型は、自モジュールのスキーマの `Tables`（`com.example.demo.jooq.<スキーマ名>.Tables`）のテーブルと列を使う（[ADR-067](../../adr/ADR-067-open-jooq-generated-module.md)）。

この文書の `T_ORDER`、`T_ORDER_LINE` と、その Record の `TOrderRecord`、`TOrderLineRecord` は、説明用の仮の生成型である。
`T_ORDER` は `ORDER_ID`、`CUSTOMER_ID`、`ORDER_STATUS_TYP`、`TRACKING_NUMBER`、`DISCOUNT_JPY`、`PLACED_AT`、`LOCK_NO` の列を、`T_ORDER_LINE` は `ORDER_ID`、`LINE_NO`、`PRODUCT_CODE`、`ORDERED_COUNT`、`UNIT_PRICE_JPY`、`LOCK_NO` の列を持つとする。
二つのテーブルは、ほかに[共通カラム](../../database/postgresql-common-columns.md)の `CREATED_*`、`UPDATED_*`、`PATCHED_*` を持つ。
`PLACED_AT` の生成型は、[日時とタイムゾーンの規約](../../datetime/timezone-conventions.md)のとおり `Instant` である。
生成型の扱いは[jOOQコード生成物の管理](../../database/jooq-codegen.md)に従う。

`CommonColumns` は `shared.persistence` の共通処理であり（[ADR-048](../../adr/ADR-048-add-shared-module-for-jooq-common-code.md)）、共通カラムの値を作って `TableWriter` に渡す。Repository は使わない。
`*_PGM_CD` の値の求め方は [PostgreSQL の共通カラム](../../database/postgresql-common-columns.md)に従う。
`TableWriter` も `shared.persistence` の共通処理であり、業務テーブルの INSERT と UPDATE を組み立てて実行する唯一の入口である（[ADR-054](../../adr/ADR-054-detect-optimistic-lock-conflicts-by-update-count.md)）。

## 必須の記述

- `@Repository` を付けた package-private の `class` にし、`final` を付けず、`<Aggregate>Repository` を実装する。
- `DSLContext` と `shared` の `TableWriter` を package-private のコンストラクタで受け取り、`private final` のフィールドに持つ。
  `CommonColumns` は受け取らない。共通カラムは `TableWriter` が書く。
- メソッドは、Repository のインタフェースのメソッドを `@Override` で実装し、共通の処理だけを private メソッドにする。
- SQL は生成されたテーブルと列で組み立て、Plain SQL と `withRenderSchema(false)` を使わない（[jOOQのSQLの書き方](../../database/jooq-usage.md)）。
- 集約を読む SQL の列の選択と変換は、private メソッド `select<Aggregate>s()` 一つに置く。
  取り出しのメソッドは、そこへ `where` と `orderBy` を足す。
- `nextId()` を実装する。採番の方法は、UUID v7 を主キーにする最初のテーブルを作るときに決める（[PostgreSQLの主キー](../../database/postgresql-primary-keys.md#uuidの採番)）。
- 列は `convertFrom` で値オブジェクトと enum に変える（`T_ORDER.ORDER_ID.convertFrom(OrderId::new)`）。
- 集約の状態は、読むときに状態の列の値を `Kind.valueOf` で状態の種類にし、`Kind` の switch で状態の record にする（最小の例の `state`）。
  状態のデータの列があるときは、`row(T_ORDER.ORDER_STATUS_TYP, T_ORDER.TRACKING_NUMBER).mapping(...)` で状態の列と一緒に一つの値にする。
  書くときは、状態の列に `state().kind().name()` を書き、状態のデータを record パターンの switch で取り出して書く（最小の例の `trackingNumberValue`）。
  状態にないデータの列は空文字にする（[PostgreSQLのデータ型](../../database/postgresql-data-types.md#文字列の既定値)）。
- 子の Entity は、`multiset` の副問い合わせで集約ルートと同じ SQL で読み、`convertFrom(lines -> lines.map(Records.mapping(OrderLine::new)))` で Entity のリストにする。
  副問い合わせには、子を識別する列の `orderBy` を付ける。
- `select` に並べる列の順は、`Order.restore` と Entity のコンストラクタの引数の順に合わせる。
  集約ルートの `LOCK_NO` も選び、`restore` の `lockNo` に渡す。
- 集約は `fetchOptional(Records.mapping(Order::restore))` か `fetch(Records.mapping(Order::restore))` で作り、`Order.place` を使わない。
- 集約の形は、クラスの定数として一度だけ宣言する。
  `AggregateTable.of(T_ORDER, T_ORDER.PUBLIC_ID, order -> order.id().value(), T_ORDER.ORDER_ID, LINES)` は、ルートのテーブル、ルートを一つに決める一意の列、集約ルートからその列の値を取る関数、内部の主キー、子を渡す。
  関数を宣言に持つため、`insert` と `update` に一意の列の値を別に渡さず、別の集約ルートの値と組にして渡す誤りが書けない。
  定数の型は `AggregateTable<TOrderRecord, UUID, Order>` のように、第 3 型引数に集約ルートのクラスを指定する。`update` が版の持ち主をこの型で受け取るため、版の数値を返すラムダは渡せない。
  `ChildTable.of(T_ORDER_LINE, T_ORDER_LINE.ORDER_ID, Tables.H_ORDER_LINE, T_ORDER_LINE.LINE_NO)` は、子のテーブル、親の内部の主キーを持つ外部キーの列、削除する前の行を写す履歴の表、親の中で行を同定する自然キーの列を渡す（[履歴の表](../../database/postgresql-logical-design.md#履歴の表)）。
  自然キーの列の型は `Integer`、`Long`、`Short`、`String`、`UUID` に限り、その列の組を子のテーブルの一意制約で裏づける。
  外部キーの列は、親の内部の主キーと同じ型（`Long`）であることしかコンパイルで確かめられない。正しい列を渡したことは、`@DatabaseTest` の往復で確かめる。
- `add` は、`tableWriter.insert(ORDER, order, ルートの列の値, 子の全行)` を呼ぶ。
  ルートの列の値は、ラムダで `ColumnValues` に `set(列, 値)` で渡す。一意の列、内部の主キー、共通カラムは書かない（渡すと `IllegalArgumentException` になる）。
  子の全行は、`LINES.rows(order.lines(), (line, set) -> ...)` で作って渡す。子の自然キーの列も `set` で書く。
  子を宣言していない集約は、子の行を渡さない。
  内部の主キーは `TableWriter` が `RETURNING` で受けて子の外部キーに書くため、読み直さない。
  一意制約の違反（`23505`）は `Kind.UNIQUE` の、`lock_timeout` までに行のロックを取れないこと（`55P03`）は `Kind.LOCK` の `ConflictException` に、`TableWriter` が変える。
  値オブジェクトと enum は、アクセサ（`value()`、`amount()`、`name()`）で列の値に直す。
- 同じ集約の 2 回目の保存を処理済みとして正常に終える集約は、`of` の代わりに `AggregateTable.ofIdempotentOn(T_PAYMENT, T_PAYMENT.PUBLIC_ID, payment -> payment.id().value(), T_PAYMENT.PAYMENT_ID, List.of(T_PAYMENT.TENANT_PUBLIC_ID, T_PAYMENT.ORDER_PUBLIC_ID))` で宣言する（`JooqPaymentRepository`）。
  5 番目の引数は重複を許す一意索引の列で、子はその後ろに渡す。
  列は、述語と式のない一意索引の列とちょうど同じ組にし（テナントの列を含む）、ルートを一つに決める一意の列を含めない。
  その `add` は `boolean` を返し、`tableWriter.insert(...)` の戻り値をそのまま返す。衝突したら何も書かずに `false` が返り、ほかの一意制約の違反は `ConflictException` になる。
  `of` で宣言した集約の `insert` は常に `true` を返すため、戻り値を使わない。
- `update` は、`tableWriter.update(ORDER, order, ルートの列の値, 子の全行)` を呼ぶ。
  `order` は `Versioned` を実装する集約ルートで、`TableWriter` がその `lockNo()` を期待する版にする。
  ルートの列の値と子の全行は、`add` と同じラムダと変換を共有する。
  集約ルートの業務の列が変わらなくても、集約ルートの行を更新して版を進める。
  0 件のとき、行がなければ `shared.failure` の `NotFoundException` が、行があれば `shared.concurrency` の `ConflictException` が投げられる。
  Repository は例外を作らず、関数も渡さない。
- 子の行は、`TableWriter.update` が、ルートの行ロックを取った後に差分で書く（手順は[PostgreSQL の排他制御](../../database/postgresql-concurrency-control.md)）。
  Repository は子の読み取り、削除、更新、追加の振り分けを書かない。
  渡した子の全行が保存後の姿になるため、子の一部だけを渡さない。保存後に子が空なら、空の一覧を渡す。
- `update` は、`TableWriter.update` を、そのメソッドの中で直接呼ぶ。
  別のメソッドを経由すると、ArchUnit の検査が呼び出しを見つけられない。
- 集約ルートを受け取る public メソッドは `add` と `update` だけにする。
  期待する版を持つ書き込みは、集約ルートを受け取る `update` に限る。識別子と版を受け取るメソッドを作らない。
  `delete` と、版を比べない更新（在庫の引き当てなど）は、`TableWriter` に入口がない。必要になったときに [ADR-054](../../adr/ADR-054-detect-optimistic-lock-conflicts-by-update-count.md) を更新して入口を足す。
- jOOQ の `executeWithOptimisticLocking` と `recordVersionFields` を使わない。
  これらは `UpdatableRecord.store()` でしか働かず、この役割は UPDATE を `TableWriter` で書く（[PostgreSQL の排他制御](../../database/postgresql-concurrency-control.md)）。
- 共通カラムのうち、このクラスが参照するのは、集約の復元のために読む `LOCK_NO` だけにし、`LOCK_NO` を書かず、`CREATED_*`、`UPDATED_*`、`PATCHED_*` の列を参照しない（[ADR-048](../../adr/ADR-048-add-shared-module-for-jooq-common-code.md)）。
  `ColumnValues` に共通カラムを渡すと `IllegalArgumentException` になる。
- Spring の例外（`CannotAcquireLockException`、`DuplicateKeyException`）を catch して `ConflictException` に変えない。
  書き込みの行ロックの失敗（`55P03`）と一意制約の違反（`23505`）は、`TableWriter` が SQLSTATE で見分けて、原因を付けない `ConflictException`（`Kind.LOCK` か `Kind.UNIQUE`）にする（[ADR-054](../../adr/ADR-054-detect-optimistic-lock-conflicts-by-update-count.md)、[ADR-062](../../adr/ADR-062-map-business-exceptions-to-404-409-422.md)）。
  Spring は `21000`（`CARDINALITY_VIOLATION`）も `DuplicateKeyException` にまとめるため、型で catch して 409 にすると、実装の誤りを 409 に隠す。
  `SELECT ... FOR UPDATE NOWAIT` を Repository が書く必要が出たら、`TableWriter` に入口を足す ADR-054 の更新から始める。
- `@Transactional` を付けない。
- クラス、フィールド、コンストラクタに Javadoc を書く。
- `infrastructure.persistence` のパッケージに `@NullMarked` を宣言する `package-info.java` を置く。

`ConflictException` は、`ApiExceptionHandler` が 409 の Problem Details にする（[ADR-054](../../adr/ADR-054-detect-optimistic-lock-conflicts-by-update-count.md)）。
行がないときの `NotFoundException` は 404 になる（[ADR-062](../../adr/ADR-062-map-business-exceptions-to-404-409-422.md)）。
ステータスコードの使い分けは[HTTPステータスコードの選択](../../web-api/status-codes.md)と[更新の競合制御](../../web-api/optimistic-locking.md)に従う。

PostgreSQL には MULTISET がなく、jOOQ は `jsonb_agg` による JSON の集約で模倣する。
子の行が数千に及ぶ集約では、二つの SQL に分けて読むほうが速いことがある。
この規約は子の Entity の読み取りを `multiset` に固定する。
速度が足りないと判断したら、二つの SQL に分ける前に実装を止めて利用者に確認する。

## 並び順の許可リスト

一覧の取り出しは、並び順を `domain.model` の enum（`OrderSortKey`）と record（`OrderSort`）のリストで受け取ることがある。
jOOQ の Repository は、`default` のない `switch` 式で enum の定数ごとに生成済みの列を返す。
この `switch` 式が許可リストであり、enum に定数を足して列を足し忘れると、コンパイルが失敗する。
並び順の最後には主キーを一意な tie-breaker として足し、指定がなければ Repository のインタフェースの Javadoc に書いた既定の並び順で並べる（[ADR-013](../../adr/ADR-013-standardize-http-api-contracts.md)）。
`sort` の項目名を enum に直すのは [QueryService](query-service.md#並び順の変換) であり、この写し方を選んだ理由は [ADR-081](../../adr/ADR-081-map-list-sort-via-domain-enum-and-exhaustive-switch.md) に示す。
列を名前で作る API の扱いは[jOOQのSQLの書き方](../../database/jooq-usage.md)に従う。

```java
// com.example.demo.ordering.domain.model.OrderSortKey
/** 注文の一覧を並べられる項目。 */
public enum OrderSortKey {
  /** 受け付けた時刻。 */
  PLACED_AT,
  /** 注文の状態。 */
  STATUS
}

// com.example.demo.ordering.domain.model.OrderSort
/**
 * 注文の一覧の並び順の一つ。
 *
 * @param key 並べる項目
 * @param descending 降順なら true
 */
public record OrderSort(OrderSortKey key, boolean descending) {

  /** 項目のない並び順を拒否する。 */
  public OrderSort {
    if (key == null) {
      throw new IllegalArgumentException("key must not be null");
    }
  }
}
```

```java
// com.example.demo.ordering.infrastructure.persistence.JooqOrderRepository（抜粋）
@Override
public List<Order> findByCustomerSortedBy(
    final CustomerId customerId, final List<OrderSort> sorts) {
  return selectOrders()
      .where(T_ORDER.CUSTOMER_ID.eq(customerId.value()))
      .orderBy(orderByOf(sorts))
      .fetch(Records.mapping(Order::restore));
}

/** 並び順を生成済みの列の SortField にし、最後に主キーを足す。 */
private static List<SortField<?>> orderByOf(final List<OrderSort> sorts) {
  final List<SortField<?>> fields = new ArrayList<>();
  for (final OrderSort sort : sorts) {
    final Field<?> column = columnOf(sort.key());
    fields.add(sort.descending() ? column.desc() : column.asc());
  }
  if (sorts.isEmpty()) {
    fields.add(T_ORDER.PLACED_AT.desc());
  }
  fields.add(T_ORDER.ORDER_ID.desc());
  return fields;
}

/** 並べる項目を生成済みの列に写す。この switch 式が並び順の許可リストである。 */
private static Field<?> columnOf(final OrderSortKey key) {
  return switch (key) {
    case PLACED_AT -> T_ORDER.PLACED_AT;
    case STATUS -> T_ORDER.ORDER_STATUS_TYP;
  };
}
```

## 依存してよい型、してはいけない型

- **依存してよい型**：`java..` の標準型、`org.jspecify..`、jOOQ の API（`org.jooq..`）、jOOQ の生成型（`com.example.demo.jooq..`）、`shared.persistence` の共通処理（`TableWriter`、`ColumnValues`、`AggregateTable`、`ChildTable`、`ChildRows`）、`shared.concurrency` の `Versioned`、同じモジュールの `domain.model` の集約、Entity、値オブジェクト、enum、Repository、`@Repository`。
- **依存してはいけない型**：`application`、`domain.service`、`presentation.web`、`infrastructure.client` の型、モジュールルートの型、他の機能モジュールの型とテーブル、`@Transactional`、対応づけのライブラリ（MapStruct、ModelMapper、Dozer）。

## 最小の例と典型的な例

最小の例は、`findById`、`add`、`update` を実装した `JooqOrderRepository` である。

```java
package com.example.demo.ordering.infrastructure.persistence;

import static com.example.demo.jooq.ordering.Tables.T_ORDER;
import static com.example.demo.jooq.ordering.Tables.T_ORDER_LINE;
import static org.jooq.impl.DSL.multiset;
import static org.jooq.impl.DSL.row;
import static org.jooq.impl.DSL.select;

import com.example.demo.jooq.ordering.Tables;
import com.example.demo.shared.persistence.AggregateTable;
import com.example.demo.shared.persistence.ChildTable;
import com.example.demo.shared.persistence.ColumnValues;
import com.example.demo.shared.persistence.TableWriter;

/** 注文の集約を jOOQ で保存し、取り出す。 */
@Repository
class JooqOrderRepository implements OrderRepository {

  /** 注文の明細。親の中の行は、明細番号で同定する。 */
  private static final ChildTable<TOrderLineRecord> LINES =
      ChildTable.of(T_ORDER_LINE, T_ORDER_LINE.ORDER_ID, Tables.H_ORDER_LINE, T_ORDER_LINE.LINE_NO);

  /** 注文の集約。ルートは公開 ID で一つに決める。 */
  private static final AggregateTable<TOrderRecord, UUID, Order> ORDER =
      AggregateTable.of(
          T_ORDER, T_ORDER.PUBLIC_ID, order -> order.id().value(), T_ORDER.ORDER_ID, LINES);

  /** SQL を組み立てて実行する jOOQ のコンテキスト。 */
  private final DSLContext dsl;

  /** 注文の集約を INSERT と UPDATE で書く shared の入口。 */
  private final TableWriter tableWriter;

  /** jOOQ のコンテキストと shared の入口を受け取る。 */
  /* package */ JooqOrderRepository(final DSLContext dsl, final TableWriter tableWriter) {
    this.dsl = dsl;
    this.tableWriter = tableWriter;
  }

  @Override
  public Optional<Order> findById(final OrderId id) {
    return selectOrders()
        .where(T_ORDER.PUBLIC_ID.eq(id.value()))
        .fetchOptional(Records.mapping(Order::restore));
  }

  @Override
  public void add(final Order order) {
    tableWriter.insert(
        ORDER,
        order,
        set -> rootColumns(order, set),
        LINES.rows(order.lines(), JooqOrderRepository::lineColumns));
  }

  @Override
  public void update(final Order order) {
    tableWriter.update(
        ORDER,
        order,
        set -> rootColumns(order, set),
        LINES.rows(order.lines(), JooqOrderRepository::lineColumns));
  }

  /** 注文の列の値。公開 ID と内部の主キー、共通カラムは TableWriter が書く。 */
  private static void rootColumns(final Order order, final ColumnValues<TOrderRecord> set) {
    set.set(T_ORDER.CUSTOMER_ID, order.customerId().value())
        .set(T_ORDER.ORDER_STATUS_TYP, order.state().kind().name())
        .set(T_ORDER.TRACKING_NUMBER, trackingNumberValue(order.state()))
        .set(T_ORDER.DISCOUNT_JPY, order.discount().amount())
        .set(T_ORDER.PLACED_AT, order.placedAt());
  }

  /** 明細の列の値。自然キーの明細番号は書き、親の外部キーは TableWriter が書く。 */
  private static void lineColumns(final OrderLine line, final ColumnValues<TOrderLineRecord> set) {
    set.set(T_ORDER_LINE.LINE_NO, line.lineNumber())
        .set(T_ORDER_LINE.PRODUCT_CODE, line.productCode().value())
        .set(T_ORDER_LINE.ORDERED_COUNT, line.quantity().value())
        .set(T_ORDER_LINE.UNIT_PRICE_JPY, line.unitPrice().amount());
  }

  // findByCustomer と countUnshippedByCustomer は典型的な例に示す。
  // nextId() の採番は、最初の UUID v7 の主キーのテーブルを作るときに決めるため、ここには示さない。

  /** 注文の列と明細を、Order.restore の引数の型と順に選ぶ。 */
  private SelectJoinStep<
          Record7<OrderId, CustomerId, OrderState, List<OrderLine>, Money, Instant, Long>>
      selectOrders() {
    return dsl.select(
            T_ORDER.ORDER_ID.convertFrom(OrderId::new),
            T_ORDER.CUSTOMER_ID.convertFrom(CustomerId::new),
            row(T_ORDER.ORDER_STATUS_TYP, T_ORDER.TRACKING_NUMBER)
                .mapping(
                    (code, trackingNumber) ->
                        state(OrderState.Kind.valueOf(code), trackingNumber)),
            multiset(
                    select(
                            T_ORDER_LINE.LINE_NO,
                            T_ORDER_LINE.PRODUCT_CODE.convertFrom(ProductCode::new),
                            T_ORDER_LINE.ORDERED_COUNT.convertFrom(Quantity::new),
                            T_ORDER_LINE.UNIT_PRICE_JPY.convertFrom(Money::new))
                        .from(T_ORDER_LINE)
                        .where(T_ORDER_LINE.ORDER_ID.eq(T_ORDER.ORDER_ID))
                        .orderBy(T_ORDER_LINE.LINE_NO))
                .convertFrom(lines -> lines.map(Records.mapping(OrderLine::new))),
            T_ORDER.DISCOUNT_JPY.convertFrom(Money::new),
            T_ORDER.PLACED_AT,
            T_ORDER.LOCK_NO)
        .from(T_ORDER);
  }

  /** 追跡番号の列の値。出荷でない状態は空文字にする。 */
  private static String trackingNumberValue(final OrderState state) {
    return switch (state) {
      case Shipped(TrackingNumber trackingNumber) -> trackingNumber.value();
      case Placed _, Confirmed _ -> "";
    };
  }

  /** 状態の列の種類と追跡番号の列から、注文の状態を作る。 */
  private static OrderState state(final OrderState.Kind kind, final String trackingNumber) {
    return switch (kind) {
      case PLACED -> new Placed();
      case CONFIRMED -> new Confirmed();
      case SHIPPED -> new Shipped(new TrackingNumber(trackingNumber));
    };
  }
}
```

典型的な例は、複数の注文を返す `findByCustomer` と、件数を返す `countUnshippedByCustomer` である（抜粋）。
`findByCustomer` は `selectOrders` に条件と並び順を足し、明細も同じ SQL で読む。

```java
@Override
public List<Order> findByCustomer(final CustomerId customerId) {
  return selectOrders()
      .where(T_ORDER.CUSTOMER_ID.eq(customerId.value()))
      .orderBy(T_ORDER.PLACED_AT.desc(), T_ORDER.ORDER_ID.desc())
      .fetch(Records.mapping(Order::restore));
}

@Override
public long countUnshippedByCustomer(final CustomerId customerId) {
  return dsl.fetchCount(
      T_ORDER,
      T_ORDER.CUSTOMER_ID.eq(customerId.value())
          .and(
              T_ORDER.ORDER_STATUS_TYP.in(
                  OrderState.Kind.PLACED.name(), OrderState.Kind.CONFIRMED.name())));
}
```

## 対応するテスト

`@DatabaseTest` で、`add` してから読み戻す往復と、`update` してから読み戻す往復を確かめる。
子の行を持つ集約は、`update` で子の行が差分（削除、更新、追加）のとおりに変わることも確かめる。
Repository のテストは列と集約の往復と子の行の差分だけを確かめ、競合と行がない場合のテストを Repository ごとには書かない。
版の条件、件数の判定、競合と行なしの区別、ロック待ちの変換は、`shared` の `TableWriterTest` と `TableWriterConcurrencyTest` が実 PostgreSQL で確かめる。
共通カラムの値はテストの検証対象にする（[PostgreSQL の共通カラム](../../database/postgresql-common-columns.md)）。
テストは同じ `infrastructure.persistence` パッケージのテストソースに置き、`new JooqOrderRepository(dsl, new TableWriter(dsl, commonColumns))` でテスト対象を作る。
テストの例は [Repository](repository.md) の「対応するテスト」に示す。
列と集約の変換は、この往復で確かめる。
ロールバックの扱いは[バックエンドのDBテスト](../testing-database.md)に従う。

## アンチパターン

- jOOQ の Record や `Result` を、Repository の戻り値にして `application` へ渡す。
- 明細の行を、集約ルートと別のメソッドで保存する。
  集約の不変条件を保ったまま保存できない。
- `INSERT ... ON CONFLICT` の UPSERT で、`add` と `update` を一つの SQL で兼ねる。
  `lock_no` の比較を通らずに上書きし、他の人が消した注文を作り直す。
- `dsl.insertInto`、`dsl.update`、`dsl.deleteFrom`、`UpdatableRecord.store()` などで、`TableWriter` を通さずに INSERT、UPDATE、DELETE を書く。
  版の条件か件数の判定を忘れると、他の人の更新を黙って上書きし、一意制約の違反が 409 ではなく 500 になる。
- `update` で、`TableWriter.update` を呼ばずに保存する、または `OrderId` と `long lockNo` を受け取るメソッドを作って版を比べない保存をする。
  版は進むが、古い集約の保存を止めない。
- 子の一部だけを `ChildRows` に渡して、残りを残そうとする。
  渡した子の全行が保存後の姿になるため、渡さなかった子は削除される。
- 子の集合が増減する集約を、全部の子を消して入れ直す全置換で保存する。
  子の `CREATED_*` が保存のたびに変わる。
- `CREATED_*`、`UPDATED_*`、`PATCHED_*` の列に、`Clock` やトレースの値を直接書く。
  共通カラムの値の作り方が Repository ごとに食い違う。
- 一覧の取り出しで、注文ごとに明細を読む SQL を発行する。
  注文の件数だけ SQL が増える。
- 列の選択と変換を取り出しのメソッドごとに書き、同じ変換を何か所にも置く。
- 集約を作るときに `Order.place` を使う。
  保存済みの状態と割引額が、受付の初期値に戻る。
- 変換の中で、業務規則を判定する、または既定値を補う。
- 並び順の項目を、応答 JSON の項目名の文字列のまま Repository に渡し、`Map<String, Field<?>>` で列を引く（[ADR-081](../../adr/ADR-081-map-list-sort-via-domain-enum-and-exhaustive-switch.md)）。
- `into(Class)`、`fetchInto(Class)`、`fetchMap(Field, Class)`、`from(Object)`、`DefaultRecordMapper`、ModelMapper、Dozer で、列と項目を名前のリフレクションで対応づける。
  列や項目の名前を変えたときの誤りが、コンパイルで見つからない。
  集約が `Order.restore` と値オブジェクトの検証を通らず、private のフィールドへ直接書き込まれることがある。
  書き込みの `from(Object)` では、ドメインのフィールド名を変えると、その列だけが例外を出さずに保存されなくなる。
  理由の詳細は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) の選択肢14に示す。
- 変換を別の Mapper のクラスや MapStruct に切り出す。
- jOOQ のコード生成の `forcedTypes` と `Converter` で、列を Domain の値オブジェクトに対応づける。
  共有の生成パッケージ `com.example.demo.jooq` が、モジュールの Domain の型に依存する。
- Repository に `@Transactional` を付ける。
- Spring Data の Repository のインタフェースを継承する。
- 他の機能モジュールのテーブルを読み書きする。
  他の機能モジュールの情報は、相手の[参照のインタフェース](feature-queries.md)で読む。
- `application` の CommandHandler や QueryService、`domain.service`、モジュールルートの型を使う。
  Presentation のほかに処理の入口ができ、トランザクション境界が Application の外にも広がる。

## 作成時のチェックリスト

- [ ] `infrastructure.persistence` に置き、名前を `Jooq<Aggregate>Repository` にする。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.repositoryImplementationsAreJooqRepositories］
- [ ] `@Repository` を付けた型は `infrastructure.persistence` にだけ置く。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.repositoriesResideInPersistenceAdapters］
- [ ] Domain のインタフェースの実装を `infrastructure` に置く。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.domainInterfacesAreImplementedInInfrastructure］
- [ ] jOOQ の API と生成型は `infrastructure.persistence` の中だけで使う。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.databaseTechnologyApisAreOnlyUsedByPersistenceAdapters］
- [ ] `presentation.web`、`infrastructure.client` に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.dependenciesPointInward］
- [ ] `application`、`domain.service`、モジュールルートの型に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.infrastructureDependsOnlyOnDomainModel］
- [ ] `shared` の型は `infrastructure.persistence` の中だけで使う。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.sharedModuleIsUsedOnlyByPersistenceAdapters］
- [ ] `@Transactional` を付けない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.transactionalMethodsArePublicApplicationMethods］
- [ ] package-private の class にし、`DSLContext` と `shared` の `TableWriter` をコンストラクタで受け取る。［自分で点検］
- [ ] 列の選択と変換を `select<Aggregate>s()` 一つに置き、列を `convertFrom` で値オブジェクトと enum に変える。［自分で点検］
- [ ] 状態は、列から読むときに `Kind` の switch で record を作り、列に書くときに record パターンの switch でデータを取り出す。［自分で点検］
- [ ] 子の Entity を `multiset` で集約ルートと同じ SQL で読み、集約を `Records.mapping(Order::restore)` で作る。［自分で点検］
- [ ] `multiset` の副問い合わせに、子を識別する列の `orderBy` を付ける（`orderBy(T_ORDER_LINE.LINE_NO)`）。［自分で点検］
- [ ] 集約ルートの `LOCK_NO` を選び、`restore` の `lockNo` に渡す。［自分で点検］
- [ ] 集約の形を `AggregateTable` と `ChildTable` のクラスの定数として一度だけ宣言し、子の外部キーの列に親の内部の主キーを指す列を渡す。同じ子のテーブルを別の集約で宣言しない。［テストで検査：AggregateDeclarationsTest（宣言の重複）、AggregateDeclarationInspectionTest（外部キーとの突き合わせ）］
- [ ] Spring の例外（`CannotAcquireLockException`、`DuplicateKeyException`）を catch して `ConflictException` に変えない。［自分で点検］
- [ ] `add` は `tableWriter.insert(...)` を呼び、ルートの列と子の全行を `ColumnValues` で渡す。`insertInto` を呼ばない。［ArchUnit で検査：TableWriterArchTest.tableWritesGoThroughTableWriter］
- [ ] 同じ集約の 2 回目を処理済みとする集約は `ofIdempotentOn` で宣言し、列を述語と式のない一意索引の列とちょうど同じ組にして、ルートを一つに決める一意の列を含めない。［テストで検査：AggregateDeclarationInspectionTest（一意索引との突き合わせ）］
- [ ] `ofIdempotentOn` で宣言したクラスの `add` は `boolean` を返す。［テストで検査：AggregateDeclarationsTest.idempotentAggregateOwnersReturnBooleanFromAdd］
- [ ] その `add` は `insert` の戻り値をそのまま返し、呼び出し側は `false` を処理済みとして扱う。［自分で点検］
- [ ] 集約ルートを受け取る `add` 以外の public メソッドは、`update` という名前で、`TableWriter.update` を、そのメソッドの中で直接呼ぶ。［ArchUnit で検査：TableWriterArchTest.repositoryUpdateCallsVersionedEntryPoint］
- [ ] 集約ルートを `Versioned` にし、`AggregateTable` の第 3 型引数にそのクラスを指定して、`update` はその集約ルートを `TableWriter.update` に渡す（テーブルから読み直した版は渡せない）。［型で検査 + 自分で点検（`Versioned` そのものを指定しない。読み直した版で集約ルートを作り直して渡さない）］
- [ ] 集約ルートを受け取る public メソッドは、`add` と `update` だけにする（`save` や `delete` のような名前は、`TableWriter.update` を呼んでも H3 が検出する）。［ArchUnit で検査：TableWriterArchTest.repositoryUpdateCallsVersionedEntryPoint］
- [ ] 子の行は `ChildTable.rows` で保存後の全行を作って渡し、子を宣言しない集約は子の行を渡さない。［自分で点検］
- [ ] jOOQ の INSERT、UPDATE、DELETE、UPSERT（`INSERT ... ON CONFLICT`）、MERGE、`TableRecord`、`UpdatableRecord`、`DAO` の書き込み、Spring JDBC と JDBC の直接の利用を、`TableWriter` の外で使わない（一覧は[アーキテクチャテスト](../architecture-tests.md)の「書き込みの入口」）。［ArchUnit で検査：TableWriterArchTest.tableWritesGoThroughTableWriter］
- [ ] jOOQ の `Settings` の `executeWithOptimisticLocking` と、コード生成の `recordVersionFields` を使わない。［自分で点検］
- [ ] 生成クラスの `CREATED_*`、`UPDATED_*`、`PATCHED_*` の列を参照しない。［ArchUnit で検査：JooqCommonColumnsArchTest.commonColumnsAreReferencedOnlyBySharedPersistence］
- [ ] 共通カラムは `TableWriter` が書く。`LOCK_NO` は読むだけにする（`ColumnValues` に渡すと実行時に拒否する）。［自分で点検］
- [ ] `@PlainSQL` の付いた jOOQ の API を使わない。［ArchUnit で検査：DatabaseConventionsArchTest.plainSqlApisAreNotUsed］
- [ ] `DSL.unquotedName` と `DSL.keyword` を使わない。［ArchUnit で検査：DatabaseConventionsArchTest.verbatimSqlApisAreNotUsed］
- [ ] `DSL.name`、`DSL.quotedName`、`DSL.systemName`、`Name.append` を使わない。［ArchUnit で検査：DatabaseConventionsArchTest.nameBuildingApisAreNotUsed］
- [ ] 並び順は `domain.model` の enum で受け取り、`default` のない `switch` 式で生成済みの列に写し、主キーを最後に足す。リクエストの値を `Table.field(String)` と `DSL.field(Name)` に渡さない。［自分で点検］
- [ ] `withRenderSchema(false)` を使わない。［ArchUnit で検査：DatabaseConventionsArchTest.renderSchemaIsNotChanged］
- [ ] jOOQ の `Settings` の `statementType` と `paramType` を変えない。［ArchUnit で検査：DatabaseConventionsArchTest.statementTypeAndParamTypeAreNotChanged］
- [ ] 自分のモジュールのスキーマ以外の jOOQ の生成クラスを使わない。［ArchUnit で検査：DatabaseConventionsArchTest.persistenceAdaptersUseOnlyOwnGeneratedSchema］
- [ ] `JdbcTemplate` と生の JDBC を使わず、`DSLContext` の `set`、`connection` などを呼ばない。［ArchUnit で検査：DatabaseConventionsArchTest.moduleCodeDoesNotUseJdbc、moduleCodeDoesNotChangeConnectionSettings］
- [ ] 変換で `Order.place`、業務規則、既定値、Mapper のクラス、次の ArchUnit の規則が検査しないリフレクションの対応づけを使わない。［自分で点検］
- [ ] jOOQ の `into`、`intoMap`、`intoGroups`、`fetchMap`、`fetchGroups`、名前が `Into` で終わるメソッドを `Class` を渡して呼ばず、`Record` の `into(Object)` と `from(Object)`、`DSLContext.newRecord(Table, Object)` を呼ばない。［ArchUnit で検査：ClassRoleArchTest.jooqReflectionMappingIsNotUsed］
- [ ] MapStruct、ModelMapper、Dozer、`DefaultRecordMapper`、`DefaultRecordUnmapper` に依存しない。［ArchUnit で検査：ClassRoleArchTest.mappingLibrariesAreNotUsed］
- [ ] クラス、フィールド、コンストラクタに Javadoc を書く。［自分で点検］
- [ ] `@DatabaseTest` で `add` と `update` の往復と、子の行の差分（削除、更新、追加）を確かめ、競合と行なしの判定は `TableWriterTest` に任せる。［自分で点検］
- [ ] `infrastructure.persistence` のパッケージに `@NullMarked` の `package-info.java` を置く。［Error Prone で検査：RequireExplicitNullMarking］

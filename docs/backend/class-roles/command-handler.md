---
type: Convention
title: クラスの役割：CommandHandler
description: application に置き、状態を変えるユースケースを一つ実行する CommandHandler の定義、置き場所と命名、必須の記述（handle と @Transactional）、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。状態を変えるユースケースを作るとき、トランザクション境界とイベントの発行の場所、外部システムを呼ぶ場所を確かめるときに読む。
tags: [convention, backend, class-role]
---

# クラスの役割：CommandHandler

`<UseCase>CommandHandler` は、状態を変えるユースケース一つを実行するクラスであり、`application` に置いて `@Service` を付ける。
public メソッドは `@Transactional` を付けた `handle` 一つだけにし、Command を受け取って Result を返す。
集約と Domain Service を組み合わせて Repository で保存し、他モジュールと外部システムの呼び出しへはイベントで伝える。
役割の決定理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に示す。

## 定義

状態を変えるユースケースには、処理の順序とトランザクション境界を一か所で決める場所が要る。
**CommandHandler**（`<UseCase>CommandHandler`）は、一つのユースケースを、[Command](command.md) の受け取りから [Result](result.md) の返却まで、一つのトランザクションで進めるクラスである。

CommandHandler は業務規則の置き場所ではない。
状態遷移の判定や金額の計算は[集約](aggregate.md)、[値オブジェクト](value-object.md)、[Domain Service](domain-service.md) に置き、CommandHandler は呼ぶ順序だけを決める。

CommandHandler は他モジュールから呼ばれない。
他モジュールは発行された[イベント](event.md)を自分の [Listener](listener.md) で受け、自分の CommandHandler を呼ぶ。

## 置き場所と命名

- `com.example.demo.<feature>.application` に置く。
- 状態を変えるユースケースごとに一つ作る（`PlaceOrderCommandHandler`、`ConfirmOrderCommandHandler`、`CancelOrderCommandHandler`、`ChargeOrderCommandHandler`）。
- 名前は業務の動詞と集約の名前に `CommandHandler` を付ける。
  動詞はユビキタス言語の語（受付の `Place`、確定の `Confirm`、取消の `Cancel`）にし、`Create`、`Update`、`Delete` のような CRUD の語にしない。
- 参照だけのユースケースは CommandHandler にせず、[QueryService](query-service.md) に置く。

## 必須の記述

- `public class` にし、`final` を付けず、`@Service` を付ける。
- クラスを継承せず、継承もさせない。
  `PgmCdAspect` は名前で対象を決め、継承した `handle` には `*_pgm_cd` を束縛しない（[ADR-051](../../adr/ADR-051-bind-pgm-cd-with-scoped-value-and-aspect.md)）。
- Java 標準の型以外の interface を実装しない。
  呼び出し側が interface だけに依存すると、外部システムに依存する CommandHandler を Listener だけが呼ぶ規則を迂回できる（ArchUnit で検査：ClassRoleArchTest.commandHandlersAndListenersDoNotImplementInterfaces）。
- public メソッドは `public <UseCase>Result handle(final <UseCase>Command command)` の一つだけにする。
  `handle` に `@Transactional` を付け、クラスには付けない。
- 依存は public のコンストラクタで受け取り、`private final` フィールドに持つ。
- `handle` の中で、Command の標準型の値を値オブジェクトに変換する（`new OrderId(UUID.fromString(command.orderId()))`）。
- 集約が見つからないときは、`.orElseThrow(() -> new NotFoundException("order not found: orderId=" + command.orderId()))` で `shared.failure` の `NotFoundException` を投げる。
  `NotFoundException` は Command が対象にする集約（HTTP API では要求のパスで指定したもの）に使い、Command が参照する別の集約や別モジュールの値が見つからないときは `BusinessRuleViolationException` を投げる（[HTTPステータスコードの選択](../../web-api/status-codes.md)）。
- 新しい集約は Repository の `add` で、状態を変えた既存の集約は `update` で、`handle` の中で保存する。
- 同じ集約の状態を変えるメソッドは、一回だけ呼ぶ。
  複数の遷移を組み合わせる操作は、集約ルートのメソッドにする（[集約](aggregate.md)）。
- Command が `VersionedCommand` のときは、`findById` の直後、状態を変える操作より前に `order.ensureLockNo(command.expectedLockNo())` を呼ぶ。
  CommandHandler は集約を DB から読み直すため、`ensureLockNo` は画面から受け取った値と読んだ値を比べる。
  Repository の `update` は、読んだ値と更新の時点の行の値を UPDATE の条件で比べる（[jOOQ の Repository](jooq-repository.md)）。
  この二つの比較で、[PostgreSQL の排他制御](../../database/postgresql-concurrency-control.md)の楽観的ロック（UPDATE の条件で画面などから受け取った `lock_no` を比べる）を満たす。
- イベントは、保存の後に `ApplicationEventPublisher` の `publishEvent` で発行する。
- 現在時刻は、コンストラクタで受け取った `Clock` から `Instant.now(clock)` で取る。
- Command が `IdempotentCommand` のときは、`handle` を `return idempotency.execute(command, <UseCase>Result.class, () -> <動詞>(command));` の 1 文にし、本体を private メソッドに置く（[ADR-126](../../adr/ADR-126-require-idempotency-key-on-all-non-safe-business-apis.md)）。
  `Idempotency` は `shared.idempotency` のインタフェースで、コンストラクタで受け取る。
  同じキーの再送には、本体を呼ばずに保存した Result を返す。
  本体が例外で終わったら、トランザクションと一緒にキーの行も rollback する。
- 別の CommandHandler を呼ばない。
  後続の処理はイベントを発行し、受信側の Listener に任せる。
- 他モジュールの情報は相手の[参照のインタフェース](feature-queries.md)で読み、Domain の型に直して集約と Domain Service に渡す。
- 画面から呼ばれる CommandHandler は、外部システムを呼ばない。
  状態を変えて保存し、イベントを発行して終える（`ConfirmOrderCommandHandler` は `OrderConfirmed` を発行する）。
  理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に示す。
- 外部システムは、そのイベントを受けた自モジュールの [Listener](listener.md) が呼ぶ CommandHandler で、[外部システムのインタフェース](external-system-interface.md)を通して呼ぶ（`OrderConfirmedListener` が `ChargeOrderCommandHandler` を呼ぶ）。
  イベント出版レジストリはトランザクションアウトボックスとして働き、コミットした確定のイベントだけが決済へ渡る（[メッセージングの設計](../../integration/async-messaging-design.md)の「DB 更新とメッセージ発行の整合」）。
- 外部システムを呼ぶ CommandHandler は、結果の行がすでにあれば何もせずに Result を返し、外部システムに冪等性キー（注文 ID）を渡す。
  外部システムの呼び出しは結果の行の保存より前に置き、呼んでいる間は行をロックしない。
  先読みは二回目の請求を省くためのもので、重複の判定ではない。
  二重の処理は、決済記録の `INSERT ... ON CONFLICT DO NOTHING` のように DB が直列にする操作で止め、衝突は例外にせず処理済みとして正常に返す（[順序保証と冪等性](../../integration/async-ordering-and-idempotency.md)の「重複の判定」）。
  同じイベントは再投入で二回以上届く（[メッセージングの設計](../../integration/async-messaging-design.md)の「配信保証」、[順序保証と冪等性](../../integration/async-ordering-and-idempotency.md)）。
- 外部システムの失敗で `FAILED` のまま残ったイベント出版は、[非同期処理の失敗時の再試行と回復](../../integration/async-failure-recovery.md)の `FailedEventPublications` の手順で再投入する。
  自動の再投入は定期のジョブが行う（[ADR-079](../../adr/ADR-079-resubmit-failed-event-publications-periodically-with-shedlock.md)）。
- クラス、フィールド、コンストラクタ、`handle` に Javadoc を書く。
- `application` のパッケージの `package-info.java` は Command と共有する。

Command の形式は、Controller の `@Valid` で検証済みである。
形式の違反は、`ApiExceptionHandler` が継承する `ResponseEntityExceptionHandler` が 400 の Problem Details にするため、CommandHandler に届かない。

業務上の失敗は[業務上の失敗の例外](business-exception.md)の型で投げ、`ApiExceptionHandler` が 404、409、422 にする（[ADR-062](../../adr/ADR-062-map-business-exceptions-to-404-409-422.md)）。
業務の状態に記録して正常に終える結果（決済の拒否、契約の不備、請求しない、処理済み）は、投げずに [Result](result.md) の値で返す。
迷ったら、失敗の前に書いた行とイベントの出版を commit してよいかで決める。
値を返すと Spring は commit し、Spring Modulith は出版を `COMPLETED` にする。
値の失敗を `setRollbackOnly()` で rollback させない。
基準は[業務上の失敗の例外](business-exception.md)の「例外と値の使い分け」に従う。

ステータスコードの使い分けは[HTTPステータスコードの選択](../../web-api/status-codes.md)に、API のエラー契約は [ADR-013](../../adr/ADR-013-standardize-http-api-contracts.md) に従う。

## 依存してよい型、してはいけない型

- **依存してよい型**：`java..` の標準型（`Clock` を含む）、`org.jspecify..`、`shared.failure` と `shared.concurrency` の例外、`shared.idempotency` の `Idempotency`、同じ `application` の Command と Result、同じモジュールの `domain.model`（集約、値オブジェクト、Repository、外部システムのインタフェース（Listener から呼ばれる CommandHandler だけ））と `domain.service`、モジュールルートの型、他モジュールの `<Feature>Queries` とルートの record、`@Service`、`@Transactional`、`ApplicationEventPublisher`、ログの `org.slf4j..`（`@Slf4j`）、Listener の `@ApplicationModuleListener`。
- **依存してはいけない型**：別の CommandHandler、Presentation の型（Request、Response）、Infrastructure の型（`JooqOrderRepository`、`PaymentGatewayClient`）、jOOQ の API と生成型、他モジュールの内部パッケージの型。

## 最小の例と典型的な例

最小の例は、注文を取り消す `CancelOrderCommandHandler` である。

```java
package com.example.demo.ordering.application;

/** 注文を取り消す。 */
@Service
public class CancelOrderCommandHandler {

  /** 注文を取り出して保存する Repository。 */
  private final OrderRepository orderRepository;

  /** イベントを発行する。 */
  private final ApplicationEventPublisher events;

  /** 取消時刻を取る時計。 */
  private final Clock clock;

  /** 同じ冪等性キーの再送に、保存した Result を返す。 */
  private final Idempotency idempotency;

  /** 依存を受け取る。 */
  public CancelOrderCommandHandler(
      final OrderRepository orderRepository,
      final ApplicationEventPublisher events,
      final Clock clock,
      final Idempotency idempotency) {
    this.orderRepository = orderRepository;
    this.events = events;
    this.clock = clock;
    this.idempotency = idempotency;
  }

  /** ロック番号を確かめて注文を取り消して保存し、取消のイベントを発行する。同じ冪等性キーの再送には、保存した Result を返す。 */
  @Transactional
  public CancelOrderResult handle(final CancelOrderCommand command) {
    return idempotency.execute(command, CancelOrderResult.class, () -> cancel(command));
  }

  private CancelOrderResult cancel(final CancelOrderCommand command) {
    final Order order =
        orderRepository
            .findById(new OrderId(UUID.fromString(command.orderId())))
            .orElseThrow(
                () -> new NotFoundException("order not found: orderId=" + command.orderId()));
    order.ensureLockNo(command.expectedLockNo());
    order.cancel();
    orderRepository.update(order);
    events.publishEvent(new OrderCancelled(order.id().value().toString(), Instant.now(clock)));
    return new CancelOrderResult(order.id().value().toString());
  }
}
```

典型的な例は、注文を受け付ける `PlaceOrderCommandHandler` の `handle` である（抜粋）。
依存は `orderRepository`、`orderLimitPolicy`、`discountPolicy`、`customerQueries`、`productQueries`、`events`、`clock` の七つである。
違反の理由は、この例の `domain.model` の enum `OrderFailure` の定数 `CUSTOMER_NOT_FOUND` と `PRODUCT_NOT_FOUND` で渡す（[業務上の失敗の例外](business-exception.md#422-の理由の-enum)）。

```java
/** 上限を確かめて注文を受け付け、会員ランクの割引を適用して保存し、受付のイベントを発行する。 */
@Transactional
public PlaceOrderResult handle(final PlaceOrderCommand command) {
  final CustomerId customerId = new CustomerId(command.customerId());
  orderLimitPolicy.ensureCanPlace(customerId);
  final Order order =
      Order.place(orderRepository.nextId(), customerId, toOrderLines(command.lines()), Instant.now(clock));
  final CustomerMembership membership =
      customerQueries
          .findMembership(command.customerId())
          .orElseThrow(
              () ->
                  new BusinessRuleViolationException(
                      OrderFailure.CUSTOMER_NOT_FOUND,
                      "customer not found: customerId=" + command.customerId()));
  final MembershipRank rank = MembershipRank.valueOf(membership.rank());
  order.applyDiscount(discountPolicy.discountFor(rank, order.subtotal()));
  orderRepository.add(order);
  events.publishEvent(
      new OrderPlaced(order.id().value().toString(), order.customerId().value(), order.placedAt()));
  return new PlaceOrderResult(order.id().value().toString());
}

/** 商品の価格を参照し、Command の明細を明細番号付きの Entity に変換する。 */
private List<OrderLine> toOrderLines(final List<PlaceOrderCommand.Line> commandLines) {
  final Map<String, BigDecimal> unitPrices =
      productQueries
          .findPrices(commandLines.stream().map(PlaceOrderCommand.Line::productCode).toList())
          .stream()
          .collect(Collectors.toMap(ProductPrice::productCode, ProductPrice::unitPrice));
  return IntStream.range(0, commandLines.size())
      .mapToObj(
          index -> {
            final PlaceOrderCommand.Line line = commandLines.get(index);
            final BigDecimal unitPrice = unitPrices.get(line.productCode());
            if (unitPrice == null) {
              throw new BusinessRuleViolationException(
                  OrderFailure.PRODUCT_NOT_FOUND,
                  "product not found: productCode=" + line.productCode());
            }
            return new OrderLine(
                index + 1,
                new ProductCode(line.productCode()),
                new Quantity(line.quantity()),
                new Money(unitPrice));
          })
      .toList();
}
```

`ConfirmOrderCommandHandler` は、注文を確定して保存し、確定のイベントを発行する（抜粋）。
代金は請求せず、決済はこのイベントを受けた `OrderConfirmedListener` が始める。

```java
// com.example.demo.ordering.application.ConfirmOrderCommandHandler（抜粋）
order.ensureLockNo(command.expectedLockNo());
order.confirm();
orderRepository.update(order);
events.publishEvent(new OrderConfirmed(order.id().value().toString(), Instant.now(clock)));
return new ConfirmOrderResult(order.id().value().toString());
```

`ChargeOrderCommandHandler` は、`OrderConfirmedListener` から呼ばれ、確定した注文の代金を請求する（抜粋）。
依存は `paymentRepository`、`paymentGateway`、`orderQueries`、`clock` である。

```java
// com.example.demo.payment.application.ChargeOrderCommandHandler（抜粋）
/** 注文の決済記録がなければ、確定した注文の合計を請求して結果を決済記録に保存する。 */
@Transactional
public ChargeOrderResult handle(final ChargeOrderCommand command) {
  final OrderId orderId = new OrderId(UUID.fromString(command.orderId()));
  final Optional<Payment> existing = paymentRepository.findByOrderId(orderId);
  if (existing.isPresent()) {
    return new ChargeOrderResult.AlreadyRecorded(existing.get().id().value().toString());
  }
  // ...（注文を読み、確定していなければ NotCharged を返す）
  final ChargeOutcome outcome = paymentGateway.charge(orderId, amount);
  final Payment payment = Payment.record(orderId, amount, outcome, Instant.now(clock));
  if (!paymentRepository.add(payment)) {
    // 衝突した行はコミット済みで、READ COMMITTED の次の文から見える。
    final Payment recorded =
        paymentRepository
            .findByOrderId(orderId)
            .orElseThrow(() ->
                new IllegalStateException(
                    "payment was not inserted but not found: orderId=" + orderId.value()));
    return new ChargeOrderResult.AlreadyRecorded(recorded.id().value().toString());
  }
  return new ChargeOrderResult.Charged(payment.id().value().toString());
}
```

## 対応するテスト

`@ApplicationModuleTest` でモジュールを起動し、`Scenario` で `handle` を呼んで、発行されたイベントを確かめる。
`Scenario` は `handle` をコミットするトランザクションで呼ぶため、`CleanGeneratedTablesExtension` で各テスト後に後始末する。
他モジュールの `<Feature>Queries` を使う CommandHandler は、`@ApplicationModuleTest(mode = BootstrapMode.DIRECT_DEPENDENCIES)` で相手のモジュールも起動する。
相手のモジュールがさらに別のモジュールに依存するときは、`BootstrapMode.ALL_DEPENDENCIES` で間接の依存まで起動する（[Listener](listener.md)の「対応するテスト」）。
書き方は[バックエンドのDBテスト](../testing-database.md)の「Spring Modulithのイベント」と「コミットするテスト」に従う。

```java
/** 注文の取消を検証する。 */
@ApplicationModuleTest
@Import(SharedTestConfiguration.class)
@ExtendWith(CleanGeneratedTablesExtension.class)
class CancelOrderCommandHandlerTest {

  /** テスト対象の CommandHandler。 */
  @Autowired private CancelOrderCommandHandler cancelOrder;

  /** 取り消す注文を準備する Repository。 */
  @Autowired private OrderRepository orderRepository;

  @Test
  @DisplayName("受付の注文を取り消すと、取消のイベントを発行する")
  void cancelsPlacedOrderAndPublishesEvent(final Scenario scenario) {
    final Order order =
        Order.place(
            orderRepository.nextId(),
            new CustomerId("C-1"),
            List.of(
                new OrderLine(
                    1, new ProductCode("P-1"), new Quantity(1), new Money(new BigDecimal("500")))),
            Instant.parse("2026-10-03T00:00:00Z"));
    orderRepository.add(order);
    final String orderId = order.id().value().toString();

    scenario
        .stimulate(() -> cancelOrder.handle(new CancelOrderCommand(orderId, new ExpectedLockNo(order.lockNo()))))
        .andWaitForEventOfType(OrderCancelled.class)
        .matchingMappedValue(OrderCancelled::orderId, orderId)
        .toArrive();
  }
}
```

## アンチパターン

- 一つのクラスに `place`、`confirm`、`cancel` のメソッドを並べ、集約ごとのサービスにする。
  依存とトランザクション境界がユースケースごとに分かれず、クラスが大きくなる。
- `CreateOrder`、`UpdateOrder`、`DeleteOrder` のような CRUD の名前にする。
  受付、確定、取消のような業務の操作がコードから読めない。
- 状態遷移の判定（`if (order.state() instanceof OrderState.Shipped)`）を CommandHandler に書く。
  集約が状態を守れず、同じ判定が CommandHandler ごとに重複する。
- 同じ集約の状態を変えるメソッドを続けて呼ぶ（`order.markPaid(); order.ship(trackingNumber);`）。
  組み合わせの手順が集約の外に出て、ユースケースごとに重複する。
- 別の CommandHandler を呼び、ユースケースを入れ子にする。
  一つのユースケースを一つのトランザクションで進めるという定義が崩れ、ユースケースが別のユースケースを呼んで連鎖する。
- クラスに `@Transactional` を付ける、または private メソッドに付ける。
- `Instant.now()` や `LocalDateTime.now()` で現在時刻を取る。
- Command のロック番号を確かめずに `update` する。
  画面が読んだ後に他の人が変えた注文を、気付かずに上書きする。
- 画面から呼ばれる CommandHandler のトランザクションの中で外部システムを呼ぶ。
  遅い外部の呼び出しの間、トランザクションと行のロックを持ち続ける。
  ロールバックしても外部の副作用は戻らず、同じ `lockNo` の確定が二つ同時に届くと両方が `ensureLockNo` を通って請求まで進み、後の一方が `update` の競合で取り消されても請求は残る（[ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md)）。
  `ClassRoleArchTest.externalSystemCommandHandlersAreDependedOnlyByListeners` が検出する。
- 外部システムを呼ぶ CommandHandler を冪等にしない（支払い済みでも請求する、冪等性キーを渡さない）。
  イベント出版の再投入で、二重に請求する。
- 他モジュールの CommandHandler を呼ぶ。
  同期の状態変更が必要に見えたら、実装を止めて利用者に確認し、ADR を起こす。

## 作成時のチェックリスト

- [ ] 状態を変えるユースケースごとに一つ作り、業務の動詞と集約の名前に `CommandHandler` を付ける。［自分で点検］
- [ ] `application` の `@Service` の名前を `CommandHandler` で終える。［ArchUnit で検査：ClassRoleArchTest.applicationServicesHaveRoleNames］
- [ ] `@Service` を付けた型は `application` か `domain.service` にだけ置く。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.servicesResideInApplicationOrDomainService］
- [ ] public メソッドは `@Transactional` を付けた `handle` 一つにし、Command を受け取って Result を返す。［ArchUnit で検査：ClassRoleArchTest.commandHandlersExposeOnlyTransactionalHandle］
- [ ] クラスに `@Transactional` を付けない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.transactionalIsNotDeclaredAtClassLevel］
- [ ] 別の CommandHandler に依存しない。［ArchUnit で検査：ClassRoleArchTest.commandHandlersDoNotDependOnOtherCommandHandlers］
- [ ] 他モジュールの CommandHandler と内部パッケージの型を使わない。［Spring Modulith で検査：ApplicationModuleArchitectureTest］
- [ ] Presentation と Infrastructure に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.dependenciesPointInward］
- [ ] jOOQ の API と生成型を使わない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.databaseTechnologyApisAreOnlyUsedByPersistenceAdapters］
- [ ] Command の値を `handle` の中で値オブジェクトに変換し、業務規則を集約と Domain Service に任せる。［自分で点検］
- [ ] 同じ集約の状態を変えるメソッドを一回だけ呼ぶ。［自分で点検］
- [ ] 新しい集約を `add` で、既存の集約を `update` で保存し、イベントを保存の後に `ApplicationEventPublisher` で発行する。［自分で点検］
- [ ] `ApplicationEventPublisher`（`ApplicationContext` を含む）の `publishEvent` を呼ぶのは `application` の CommandHandler だけにする。［ArchUnit で検査：ClassRoleArchTest.eventPublisherIsUsedOnlyByCommandHandlers］
- [ ] Command が `VersionedCommand` のときは、`handle` か、`handle` が呼ぶ private メソッドの中で直接、集約の `ensureLockNo(ExpectedLockNo)` を呼ぶ。［ArchUnit で検査：TableWriterArchTest.commandHandlersEnsureScreenLockNo］
- [ ] Command が `IdempotentCommand` のときは、`handle` の中で `Idempotency.execute` を呼ぶ。［ArchUnit で検査：IdempotencyArchTest.idempotentCommandHandlersExecuteThroughIdempotency］
- [ ] `ensureLockNo` は `findById` の直後、状態を変える操作より前に呼び、`command.expectedLockNo()` を渡す。型はコンパイルで、呼ぶ位置と渡す値はレビューで確かめる。［自分で点検］
- [ ] 外部システムのインタフェースに依存するのは CommandHandler と Client だけにする。［ArchUnit で検査：ClassRoleArchTest.externalSystemInterfacesAreUsedOnlyByCommandHandlersAndClients］
- [ ] 外部システムのインタフェースに依存する CommandHandler は、イベントを受けた `application` の Listener からだけ呼び、画面から呼ばれる CommandHandler は外部システムを呼ばない。［ArchUnit で検査：ClassRoleArchTest.externalSystemCommandHandlersAreDependedOnlyByListeners］
- [ ] 外部システムを呼ぶ CommandHandler は、結果の行がすでにあれば何もせずに Result を返し、外部システムに冪等性キーを渡す。重複の判定は DB が直列にする操作で行い、衝突は処理済みとして正常に終える。［結合テストで検査：ListenerIdempotencyTest］
- [ ] 現在時刻は `Instant.now(clock)` で取る。［自分で点検］
- [ ] 業務上の失敗は[業務上の失敗の例外](business-exception.md)の型で投げる。［ArchUnit で検査：GeneralCodingRulesArchTest.noSuchElementExceptionIsNotThrown］
- [ ] 業務の状態に記録して正常に終える結果は、例外にせず Result の値で返す。［自分で点検］
- [ ] クラス、フィールド、コンストラクタ、`handle` に Javadoc を書く。［自分で点検］
- [ ] `@ApplicationModuleTest` と `Scenario` のテストを書く。［自分で点検］
- [ ] `application` のパッケージに `@NullMarked` の `package-info.java` がある。［Error Prone で検査：RequireExplicitNullMarking］

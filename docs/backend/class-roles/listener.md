---
type: Convention
title: クラスの役割：Listener
description: 受信する側のモジュールの application に置き、他モジュールのイベントか、外部システムを呼ぶための自モジュールのイベントを受ける Listener の定義、置き場所と命名、必須の記述（on と @ApplicationModuleListener）、依存、例、テスト、冪等性の入力例の足し方、アンチパターン、作成時のチェックリストを定める。他モジュールのイベントを受けて自モジュールの状態を変えるとき、外部システムの呼び出しをイベントで始めるときに読む。
tags: [convention, backend, class-role]
---

# クラスの役割：Listener

`<Event>Listener` は、他モジュールのイベント、または外部システムを呼ぶための自モジュールのイベントを受けるクラスであり、受信する側のモジュールの `application` に package-private で置いて `@Service` を付ける。
public メソッドは `@ApplicationModuleListener` を付けた `on` 一つだけにする。
`on` はイベントから Command を作り、自モジュールの CommandHandler をちょうど一つ呼ぶ。
役割の決定理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に示す。

## 定義

他モジュールの状態の変化に応じて自モジュールの状態を変えるには、[イベント](event.md)を受ける入口が要る。
自モジュールの更新をコミットした後に外部システムを呼ぶときも、自モジュールのイベントを受ける入口が要る。
**Listener**（`<Event>Listener`）は、一つのイベントを受け、自モジュールのユースケースを一つ始めるクラスである。
`@ApplicationModuleListener` は、発行側のトランザクションがコミットした後に、新しいトランザクション（`REQUIRES_NEW`）で非同期に `on` を呼ぶ。

Listener は業務処理の置き場所ではない。
業務規則と保存は、呼び出す [CommandHandler](command-handler.md) が担う。

Listener は Infrastructure の Adapter でもない。
トランザクション境界を持つため、`application` に置く。

## 置き場所と命名

- 受信する側のモジュールの `com.example.demo.<feature>.application` に置く（在庫モジュールの `com.example.demo.inventory.application`）。
  自モジュールのイベントを受けるときは、発行したモジュールの `application` に置く（`<Aggregate>ConfirmedListener` は `com.example.demo.<feature>.application`）。
- 名前はイベントの名前に `Listener` を付ける（テストの harness の `LedgerOpenedListener`）。
- イベント一つに Listener を一つ作る。
- 受信するメソッドの名前は `on` にする。
- 呼ぶ CommandHandler は、受信側の業務の動詞で名付ける（`LedgerOpenedListener` は `RecordLedgerEntryCommandHandler` を呼ぶ）。

## 必須の記述

- `@Service` を付けた package-private の `class` にし、`final` を付けない。
- クラスを継承せず、継承もさせない。Java 標準の型以外の interface も実装しない。
  `PgmCdAspect` は名前で対象を決め、継承した `on` には `*_pgm_cd` を束縛しない（[ADR-051](../../adr/ADR-051-bind-pgm-cd-with-scoped-value-and-aspect.md)）。
- public メソッドは `@ApplicationModuleListener public void on(final <Event> event)` の一つだけにする。
- 引数のイベントは `shared.tenancy.TenantScoped` を実装する。
  `TenantListenerAspect` がイベントのテナントを、`on` のトランザクションが始まる時点で `TenantContext` に束縛する（[ADR-105](../../adr/ADR-105-bind-tenant-to-request-and-event-context.md)）。
- イベントは `@ApplicationModuleListener` だけで受け、Listener 以外のクラスでも `@EventListener` と `@TransactionalEventListener` を直接付けず、`ApplicationListener` を実装しない。
  理由は[アンチパターン](#アンチパターン)に示す。
  Spring Boot の起動の完了のようなフレームワークのイベントを受ける必要が出たら、先にこの規則と、`ClassRoleArchTest` の `eventListenersAreApplicationModuleListeners` と `applicationListenerIsNotImplemented` を変える。
- `on` はイベントの値で [Command](command.md) を作り（`new <UseCase>Command(event.<id>())`）、CommandHandler の `handle` を一回呼ぶ。
- イベントに後から足した `@Nullable` の component は、足す前に保存した出版を再投入すると `null` で届く。
  `on` と呼ぶ CommandHandler は、その component が `null` のイベントも処理する（[イベント](event.md)の「必須の記述」）。
- `@Transactional` を付けない。
  `@ApplicationModuleListener` がトランザクションを開く。
- 依存は呼ぶ CommandHandler 一つだけにし、package-private のコンストラクタで受け取る。
  フィールド名は CommandHandler の動詞にする（`recordEntry`）。
- 同じイベントを二回以上受けても結果が変わらないよう、呼ぶ CommandHandler を冪等にする。
  冪等にする方法と重複の判定の書き方は[順序保証と冪等性](../../integration/async-ordering-and-idempotency.md)に従う。
- イベントの値で状態を決めず、呼ぶ CommandHandler が処理のときに今の状態を読んで判定する。
  イベントは発行の順に届くと限らない（[順序保証と冪等性](../../integration/async-ordering-and-idempotency.md)の「プロセスの中のイベント」）。
- Listener を足したら、同じ変更で冪等性の入力例を足す（[冪等性の入力例](#冪等性の入力例)）。
- 受信に失敗したイベント出版はレジストリに `FAILED` で残り、[非同期処理の失敗時の再試行と回復](../../integration/async-failure-recovery.md)の `FailedEventPublications` の手順で再投入する。
  定期のジョブが、リスナーの方針の待ち時間を過ぎた出版を回数の上限まで自動で再投入する（[ADR-079](../../adr/ADR-079-resubmit-failed-event-publications-periodically-with-shedlock.md)）。
- 方針を `default` から変えるときは、`on` に `@ResubmissionPolicy("<名前>")`（`shared.events`）を付け、`application.yaml` の `event-publication.resubmission.policies` に同じ名前の方針を置く。
  設定にない名前を付けると起動に失敗する。
- CommandHandler が投げた業務上の失敗の扱いは、[業務上の失敗の例外](business-exception.md)の表に従う。
- クラス、フィールド、コンストラクタ、`on` に Javadoc を書く。
- 受信する側の `application` のパッケージの `package-info.java` は Command と共有する。

配信の保証と再配信は[メッセージングの設計](../../integration/async-messaging-design.md)に従う。

## 依存してよい型、してはいけない型

- **依存してよい型**：`java..` の標準型、`org.jspecify..`、発行側のモジュールのルートのイベント、同じ `application` の Command、Result、CommandHandler 一つ、`@Service`、`@ApplicationModuleListener`。
- **依存してはいけない型**：二つ目の CommandHandler、Domain の型（集約、Repository、Domain Service）、Presentation と Infrastructure の型、`ApplicationEventPublisher`、発行側のモジュールの内部パッケージの型。

## 最小の例と典型的な例

今の本番のコードには、Listener がない。
最小の例は、テストの harness の元帳を開いたことを受けて最初の明細を記録する `LedgerOpenedListener` である（`backend/src/test/java/com/example/demo/harness/LedgerOpenedListener.java`）。
harness は検査の対象を持つためのテストのコードなので、Bean を `@TestComponent` にし、Command を作らずに元帳の ID を渡す。

```java
package com.example.demo.harness;

/** 元帳を開いたことを受け取り、最初の明細を記録する。 */
@TestComponent
class LedgerOpenedListener {

  /** 明細を記録する CommandHandler。 */
  private final RecordLedgerEntryCommandHandler recordEntry;

  /* package */ LedgerOpenedListener(final RecordLedgerEntryCommandHandler recordEntry) {
    this.recordEntry = recordEntry;
  }

  /** イベントの元帳の最初の明細を記録する。 */
  @ApplicationModuleListener
  public void on(final LedgerOpened event) {
    recordEntry.handle(event.ledgerId());
  }
}
```

本番のモジュールの Listener は `@Component` にし、イベントの値で Command を作って渡す。

```java
// com.example.demo.<feature>.application.<Event>Listener（抜粋）
@ApplicationModuleListener
public void on(final <Event> event) {
  <useCase>.handle(new <UseCase>Command(event.<id>()));
}
```

`RecordLedgerEntryCommandHandler` は明細を `INSERT ... ON CONFLICT DO NOTHING` で記録するため、同じイベントを二回受けても明細は一行のままである（[冪等の書き方の例](#冪等の書き方の例)）。

## 対応するテスト

`@ApplicationModuleTest` で受信する側のモジュールを起動し、`Scenario` の `publish` でイベントを発行して、CommandHandler が変えた状態を `andWaitForStateChange` で待つ。
`publish` するイベントのテナントには、`AsTenant.TENANT` を使う。
`BootstrapMode.DIRECT_DEPENDENCIES` は直接依存するモジュールだけを起動するため、依存先のモジュールの Bean が使う、さらに先のモジュールの Bean がなく、文脈が起動しないことがある。
依存するモジュールがさらに別のモジュールに依存するときは、`BootstrapMode.ALL_DEPENDENCIES` で間接の依存まで起動する。
Listener の処理はコミットされるため、`CleanGeneratedTablesExtension` で各テスト後に後始末する。
書き方は[バックエンドのDBテスト](../testing-database.md)の「Spring Modulithのイベント」と、[バックエンドのテストコードの書き方](../testing-code-style.md)の「非同期待機」に従う。

```java
/** <Event> のイベントで <UseCase> を始めることを検証する。 */
@ApplicationModuleTest(mode = BootstrapMode.ALL_DEPENDENCIES)
@Import(SharedTestConfiguration.class)
@ExtendWith(CleanGeneratedTablesExtension.class)
class <Event>ListenerTest {

  @Test
  @DisplayName("<Event> のイベントを受けると、その<集約>の状態を変える")
  void changesStateOn<Event>(final Scenario scenario) {
    final String id = saveAggregate();

    scenario
        .publish(new <Event>(id, Instant.parse("2026-10-03T00:00:00Z"), AsTenant.TENANT))
        .andWaitForStateChange(() -> isChanged(id))
        .andVerify(changed -> assertThat(changed).as("id=%s の状態", id).isTrue());
  }

  // saveAggregate() は前提の集約を保存してその ID を返し、isChanged(id) は変えた状態を読む（省略）。
}
```

### 順序のテスト

発行側の状態が先に進んだ後にイベントが届くテストを書く。
発行側の集約を取り消した後に、取り消す前の状態のイベントを発行し、外部システムの呼び出しも行の変更もなく、出版が完了になることを確かめる。
観点は[非同期処理のテスト](../../integration/async-testing.md)の「順序のテスト」に従う。

### 冪等性の入力例

全件の結合テスト `ListenerIdempotencyTest` は、すべての Listener に同じイベントを順に 2 回と同時に 2 回届け、入力例のない Listener があると失敗する（[非同期処理のテスト](../../integration/async-testing.md)の「冪等性のテスト」）。
Listener を足したら、次の手順で入力例を足す。

1. 受信する側のモジュールのテストのパッケージに、`testkit.idempotency` の `ListenerExample` を実装するクラスを置く（harness の `LedgerOpenedListenerExample`）。
2. そのクラスを、`ListenerIdempotencyTest` の `@Import` に足す。
   テストは入力例を Spring の文脈の Bean として集めるため、`@Import` に足さない入力例は使われず、Listener が入力例のない違反になる。
3. `listener()` で `ListenerId.forListener(<Listener>.class)` を返す。
   `forListener` は、Listener のただ 1 つの `@ApplicationModuleListener` のメソッドから、イベント出版の `listener_id` と同じ ID を作る。
4. `prepare(TenantId tenant)` で、引数のテナントに前提の状態を呼ぶたびに新しく作り、そのテナントのイベントを返す。
   前提は、Listener が業務の本筋の処理を通る状態にする（`LedgerOpenedListener` なら、開いた元帳）。
5. `cd backend && ./gradlew test --tests '*ListenerIdempotencyTest'` を実行し、足した Listener の ID を挙げた失敗が出ないことを確かめる。

脇の道を通る前提（取り消した集約など）を選ぶと、1 回目の配信が行を変えずにテストが失敗するか、1 行だけ変えて本筋の重複を確かめずに通る。

## 冪等の書き方の例

同じイベントは、定期の再投入と手での再投入で二回以上届き、同時に二つ届くこともある。
次の二つは、テストの harness のコードからの抜粋である。

一つ目は、CommandHandler が結果の行を `INSERT ... ON CONFLICT DO NOTHING` で書き、重複の判定を一意制約に任せる例である（`RecordLedgerEntryCommandHandler`）。
同時に届いた二つ目の配信は、明細の INSERT で一つ目の行ロックを待つ。
一つ目がコミットすると INSERT は 0 件になり、二つ目は正常に終える。
外部システムを呼ぶ CommandHandler は、結果の行を先に読み、あれば呼ばずに返してよい。
先読みは二度目の呼び出しを省く最適化であり、重複の判定は INSERT の一意制約が行う。

```java
@Transactional
public void handle(final UUID ledgerId) {
  final Long id =
      dsl.select(T_LEDGER.LEDGER_ID)
          .from(T_LEDGER)
          .where(T_LEDGER.PUBLIC_ID.eq(ledgerId))
          .fetchSingle(T_LEDGER.LEDGER_ID);
  dsl.insertInto(T_LEDGER_ENTRY)
      .set(T_LEDGER_ENTRY.LEDGER_ID, id)
      .set(T_LEDGER_ENTRY.ENTRY_NO, FIRST_ENTRY)
      .set(commonColumns.forInsert(T_LEDGER_ENTRY))
      .onConflictDoNothing()
      .execute();
}
```

二つ目は、外部システムの Client が冪等性キーを `Idempotency-Key` のヘッダーで送る例である（`HarnessGatewayClient`）。
先読みをすり抜けた二つ目の配信が同じ引数で呼んでも、外部システムが同じキーの要求を二重に処理しなければ、結果は一回分になる。

```java
@CircuitBreaker(name = "harness-gateway")
@Retry(name = "harness-gateway")
@Override
public void send(final UUID key, final int amount) {
  restClient
      .post()
      .uri(PATH)
      .header("Idempotency-Key", key.toString())
      .contentType(MediaType.APPLICATION_JSON)
      .body(Map.of("amount", amount))
      .retrieve()
      .toBodilessEntity();
}
```

## アンチパターン

- Listener に業務処理を書く、または Repository を直接使う。
- 一つの `on` から複数の CommandHandler を呼ぶ。
  一つが失敗するとイベントが再配信され、成功した処理も繰り返される。
- `@ApplicationModuleListener` の代わりに `@EventListener` を付ける、または `ApplicationListener` を実装する。
  イベントを発行した呼び出しの中で、発行側のトランザクションに加わって同期に動き、受信側の失敗が発行側の更新を巻き戻す。
  イベント出版レジストリにも残らないため、失敗したイベントを再投入できない。
- `@ApplicationModuleListener` の代わりに `@TransactionalEventListener` を付ける。
  既定の `AFTER_COMMIT` の受信は、発行側のスレッドで、コミットを終えた発行側のトランザクションの `afterCompletion` の中で同期に動く。
  Spring は、このときのデータアクセスがまだ元のトランザクションに加わり、後にコミットが続かないと説明している（[Spring Framework, TransactionSynchronization.afterCompletion](https://docs.spring.io/spring-framework/docs/current/javadoc-api/org/springframework/transaction/support/TransactionSynchronization.html#afterCompletion(int))）。
  受信側の CommandHandler の `@Transactional` は新しいトランザクションを開かず、まだ解放されていない発行側の接続に加わる。
  ただし、その後に `ModuleRoleTransactionManager` が継承する `DataSourceTransactionManager` が接続の auto-commit を `true` へ戻し、PostgreSQL の JDBC ドライバがそれまでの受信側の書き込みをコミットする。
  失敗した受信が途中まで書いた行も、このコミットで残る。
  受信の例外はログに出るだけで、発行側には届かない。
  受信が失敗するとイベント出版は完了にならず、再投入で受信が繰り返されるため、途中まで書いた行の上で同じ処理がもう一度動く。
  `ModuleRoleTransactionManager` はトランザクションを始めるときだけモジュールのロールへ切り替え、そのロールは発行側のコミットで接続のロールへ戻るため、加わった受信側はモジュールのロールで動かない。
  `BEFORE_COMMIT` の受信は、`@EventListener` と同じく発行側のトランザクションの中で動いて受信側の失敗が発行側の更新を巻き戻し、イベント出版レジストリにも残らない。
- 受信するクラスを `infrastructure` に置く。
- 同じイベントを二回受けると、在庫を二重に引き当てる、または代金を二重に請求する。
- Listener から別のイベントを発行し、他モジュールへ中継する。

## 作成時のチェックリスト

- [ ] `@ApplicationModuleListener` を付けたメソッドは、`application` の `<Event>Listener` の `on` にする。［ArchUnit で検査：ClassRoleArchTest.moduleListenersAreApplicationListeners］
- [ ] `@ApplicationModuleListener` の引数のイベントは `TenantScoped` を実装する。［ArchUnit で検査：ClassRoleArchTest.moduleListenerEventsAreTenantScoped］
- [ ] イベントを `@EventListener` と `@TransactionalEventListener` で受けない。［ArchUnit で検査：ClassRoleArchTest.eventListenersAreApplicationModuleListeners］
- [ ] イベントを `ApplicationListener` の実装で受けない。［ArchUnit で検査：ClassRoleArchTest.applicationListenerIsNotImplemented］
- [ ] public メソッドは `void on(<Event> event)` 一つにし、CommandHandler をちょうど一つ呼ぶ。［ArchUnit で検査：ClassRoleArchTest.listenersExposeOnlyOnAndCallOneCommandHandler］
- [ ] `application` の `@Service` の名前を `Listener` で終える。［ArchUnit で検査：ClassRoleArchTest.applicationServicesHaveRoleNames］
- [ ] `on` を public にする。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.transactionalMethodsArePublicApplicationMethods］
- [ ] クラスに `@Transactional` を付けない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.transactionalIsNotDeclaredAtClassLevel］
- [ ] 発行側のモジュールのルートのイベントだけを使い、内部パッケージの型を使わない。［Spring Modulith で検査：ApplicationModuleArchitectureTest］
- [ ] 名前をイベントの名前に `Listener` を付けた形にし、イベントごとに一つ作る。［自分で点検］
- [ ] イベントに後から足した `@Nullable` の component が `null` の出版も処理する。［自分で点検］
- [ ] 他のクラスから呼ばず、interface も実装しない。［ArchUnit で検査：ClassRoleArchTest.listenersAreNotCalled、ClassRoleArchTest.commandHandlersAndListenersDoNotImplementInterfaces］
- [ ] 呼ぶ CommandHandler は、重複を DB が直列にする操作（`INSERT ... ON CONFLICT DO NOTHING`、`lock_no` を WHERE に書く `TableWriter.update`、`SELECT ... FOR UPDATE` の後の判定）で判定し、重複を処理済みとして正常に終える（`TableWriter.update` の 0 件の更新は、種類 `version` の `ConflictException` だけを catch して読み直す）。［結合テストで検査：ListenerIdempotencyTest］
- [ ] 同じイベントの 2 回目の配信は、外部システムを呼ばないか、1 回目と同じ引数で呼ぶ。［結合テストで検査：ListenerIdempotencyTest］
- [ ] Listener の入力例を足す。［結合テストで検査：ListenerIdempotencyTest］
- [ ] 発行側の状態が先に進んだ後に届いたイベントのテストを書く（観点は[非同期処理のテスト](../../integration/async-testing.md)の「順序のテスト」）。［自分で点検］
- [ ] Runbook の[リスナーごとの失敗の原因と直し方](../../observability/runbook-event-publication-resubmission.md#リスナーごとの失敗の原因と直し方)の表に、このリスナーの行を足す。［自分で点検］
- [ ] 冪等キーを持たない外部システムを呼ぶなら、`@ResubmissionPolicy` の方針に `abandon-after-attempts: 1` を書くか決める。［自分で点検］
- [ ] 入力例の前提が、Listener の業務の本筋の処理を通る（脇の道で 1 行だけ変えて通していない）。［自分で点検］
- [ ] クラス、フィールド、コンストラクタ、`on` に Javadoc を書く。［自分で点検］
- [ ] `Scenario` の `publish` で受信を確かめるテストを書く。［自分で点検］
- [ ] 受信する側の `application` のパッケージに `@NullMarked` の `package-info.java` がある。［Error Prone で検査：RequireExplicitNullMarking］

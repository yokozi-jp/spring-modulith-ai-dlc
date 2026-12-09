---
type: Convention
title: クラスの役割：値オブジェクト
description: domain.model に置く値オブジェクトの定義、置き場所と命名、必須の記述、依存、例、不変条件の境界の両側のテスト、アンチパターン、作成時のチェックリストを定める。識別子、金額、数量のような値と不変条件の型を作るとき、固定の値の集合を enum にするときに読む。
tags: [convention, backend, class-role]
---

# クラスの役割：値オブジェクト

値オブジェクトは、識別子を持たず、値と不変条件を表す型であり、`domain.model` に `public record` として置く。
不変条件はコンパクトコンストラクタで検査し、満たさない値には `IllegalArgumentException` を投げる。
固定の値の集合は enum にし、集約の状態は enum にせず[集約](aggregate.md)の sealed interface で表す。
役割の決定理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に示す。

## 定義

業務の値を `String` や `BigDecimal` のまま扱うと、取り違えと不正な値を型で防げない。
**値オブジェクト**は、業務の値に名前と不変条件を与える型である。
等価性はすべての値で判定し、作った後で値を変えない。

値オブジェクトは [Entity](entity.md) ではない。
値が変わったら、新しい値オブジェクトを作る（`Money.plus` は新しい `Money` を返す）。

値オブジェクトは Domain の中だけで使う。
モジュールルートの record、Command と Result、Request と Response は、値オブジェクトではなく Java の標準型を持つ。

## 置き場所と命名

- `com.example.demo.<feature>.domain.model` に置く。
- 名前は値を表すユビキタス言語の名詞にする。
  識別子は対象の名前に `Id` を付け（`TenantId`、`UserId`、`MailMessageId`）、そのほかは `Money`、`Quantity`、`MailSubject` のようにする。
- 単一の値を持つ record の component は、金額の `Money` だけを `amount` にし、それ以外はすべて `value` にする。
  例は `UserId(UUID value)`、`MailSubject(String value)`、`Quantity(int value)`、`Money(BigDecimal amount)` である。
- 固定の値の集合は enum にする（`MembershipRank`）。
  集約の状態の種類は、状態の sealed interface の中の `Kind` にする（[集約](aggregate.md)）。

## 必須の記述

- `public record` または `public enum` にし、アノテーションを付けない。
- 不変条件は、コンパクトコンストラクタで検査する。
  満たさない値には `IllegalArgumentException` を投げ、メッセージは英語で、値の名前と値を含める。
- 演算は新しい値オブジェクトを返すメソッドにする（`plus`、`minus`、`times`）。
- 識別子を採番する `newId()` のような static メソッドは作らない。
  主キーの次の値は Repository の `nextId()` から得る（[Repository](repository.md)）。
- record、enum、enum の定数、コンパクトコンストラクタ、public メソッドに Javadoc を書く。
- パッケージの `package-info.java` は集約と共有する。

値オブジェクトの `IllegalArgumentException` はプログラムの誤りとして HTTP の 500 のままになる。
利用者の入力の誤りは、[Request](request.md) の形式の検証で 400 にしてから値オブジェクトを作る。
業務上の失敗は[業務上の失敗の例外](business-exception.md)の型で投げる（[ADR-062](../../adr/ADR-062-map-business-exceptions-to-404-409-422.md)）。
ステータスコードの使い分けは[HTTPステータスコードの選択](../../web-api/status-codes.md)に、API のエラー契約は [ADR-013](../../adr/ADR-013-standardize-http-api-contracts.md) に従う。

## 依存してよい型、してはいけない型

- **依存してよい型**：`java.lang..`、`java.util..`、`java.math..`、`java.time..` の標準型、`org.jspecify..`、同じ `domain.model` の値オブジェクトと enum。
- **依存してはいけない型**：Spring、jOOQ、jOOQ の生成型、JPA、Jackson の型、`domain.service`、`application`、モジュールルートの型、集約と Entity、Repository と外部システムのインタフェース。

## 最小の例と典型的な例

最小の例は、利用者の識別子の `UserId` である（`backend/src/main/java/com/example/demo/tenancy/domain/model/UserId.java`）。

```java
package com.example.demo.tenancy.domain.model;

import java.util.UUID;

/**
 * 利用者 ID（{@code public_id}）。共通カラムの作成者と更新者に登録する値でもある。
 *
 * @param value 利用者 ID の UUID
 */
public record UserId(UUID value) {}
```

`UUID` の型が値の形を表すため、`UserId` には検査する不変条件がない。

典型的な例は、演算を持つ `Money` と、範囲を検査する `Quantity` と、enum の `MembershipRank` である。

```java
/** 0 以上の金額。 */
public record Money(BigDecimal amount) {

  /** 金額 0。 */
  public static final Money ZERO = new Money(BigDecimal.ZERO);

  /** 負の金額を拒否する。 */
  public Money {
    if (amount.signum() < 0) {
      throw new IllegalArgumentException("amount must not be negative: amount=" + amount);
    }
  }

  /** 金額を足す。 */
  public Money plus(final Money other) {
    return new Money(amount.add(other.amount));
  }

  /** 金額を引く。結果が負になると IllegalArgumentException を投げる。 */
  public Money minus(final Money other) {
    return new Money(amount.subtract(other.amount));
  }

  /** 数量を掛ける。 */
  public Money times(final Quantity quantity) {
    return new Money(amount.multiply(BigDecimal.valueOf(quantity.value())));
  }
}
```

```java
/** 1 以上の数量。 */
public record Quantity(int value) {

  /** 1 未満の数量を拒否する。 */
  public Quantity {
    if (value < 1) {
      throw new IllegalArgumentException("quantity must be at least 1: value=" + value);
    }
  }
}
```

```java
/** 会員のランク。 */
public enum MembershipRank {
  /** 一般。 */
  REGULAR,
  /** シルバー。 */
  SILVER,
  /** ゴールド。 */
  GOLD
}
```

集約の状態（下書き、確定のような業務の段階）は、この形の enum にしない。
状態の sealed interface と record、状態の意味を返す `isConfirmed()` の書き方は[集約](aggregate.md)に示す。

## 対応するテスト

Spring を起動しない JUnit のテストを、値オブジェクトと同じパッケージのテストソースに置く（`QuantityTest`、`MoneyTest`）。
不変条件ごとに、通る側と通らない側の両方を確かめる。
片側だけでは、`value < 1` を `value <= 1` に変えるような比較演算子の境界の取り違えを検出できない。
境界の値は、範囲の両端を必ず生成する QuickTheories の 2 つの性質か、JUnit の `@ParameterizedTest` の具体例で書く。
文字列は、空、空白だけ、上限の長さ、上限を 1 つ超える長さを書く。
プロパティベーステストを使う理由は [ADR-012](../../adr/ADR-012-adopt-property-based-and-mutation-testing.md) にある。

```java
/** 数量の不変条件を境界の両側で検証する。 */
class QuantityTest {

  @Test
  @DisplayName("1 以上の数量は作れる")
  void acceptsQuantityOfOneOrMore() {
    qt().forAll(integers().between(1, Integer.MAX_VALUE))
        .checkAssert(value -> assertThat(new Quantity(value).value()).isEqualTo(value));
  }

  @Test
  @DisplayName("1 未満の数量は、数量を含む IllegalArgumentException になる")
  void rejectsQuantityBelowOne() {
    qt().forAll(integers().between(Integer.MIN_VALUE, 0))
        .checkAssert(value ->
            assertThatThrownBy(() -> new Quantity(value))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("quantity must be 1 or greater: value=" + value));
  }
}
```

`qt` は `org.quicktheories.QuickTheory.qt`、`integers` は `org.quicktheories.generators.SourceDSL.integers` を static import する。

PIT は既定の `FRECORD` の filter で record のコンパクトコンストラクタを変異させないため、`task be-mutation-test` はこのテストの効き目を測らない。
テストが境界の変異を殺すかは、`-PpitFeatures=-FRECORD` を付けて確かめる（[Lintとテストのリファレンス](../../tooling/lint-and-test.md)の `task be-mutation-test`）。

## アンチパターン

- 識別子や金額を、Domain の中でも `String` や `BigDecimal` のまま渡す。
  引数の順序を取り違えても、コンパイルで検出できない。
- 不変条件の検査を CommandHandler や Controller に書き、値オブジェクトは検査しない。
  検査を通らない経路から不正な値が入る。
- 値オブジェクトを class にして setter を付け、作った後で値を変える。
- 値オブジェクトを Command、Result、モジュールルートの record に持たせる。
- 固定の値の集合を `String` の定数で表す。

## 作成時のチェックリスト

- [ ] `domain.model` に置き、許可した型だけに依存する（一覧は [ArchUnit の規則](../architecture-tests.md)）。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.domainModelDependsOnlyOnAllowedTypes］
- [ ] `domain.service`、`application`、モジュールルートの型に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.dependenciesPointInward］
- [ ] `public record` にし、固定の値の集合は `public enum` にする。［自分で点検］
- [ ] 集約の状態を enum にしない。`domain.model` に、名前が `Status` か `State` で終わる enum を置かない。［ArchUnit で検査：AggregateStateArchTest.domainModelHasNoStateEnums］
- [ ] 不変条件をコンパクトコンストラクタで検査し、`IllegalArgumentException` を投げる。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.valueObjectsDoNotThrowBusinessRuleViolation］
- [ ] 演算は新しい値オブジェクトを返す。［自分で点検］
- [ ] 識別子の名前は対象の名前に `Id` を付け、単一の値の component は `Money` だけを `amount`、それ以外を `value` にする。［自分で点検］
- [ ] 利用者の入力の誤りは Request の形式の検証で 400 にし、値オブジェクトの `IllegalArgumentException` に頼らない。［自分で点検］
- [ ] Javadoc を書く。［自分で点検］
- [ ] 不変条件を、境界の両側（通る側と通らない側）で確かめる。［自分で点検］
- [ ] `domain.model` のパッケージに `@NullMarked` の `package-info.java` がある。［Error Prone で検査：RequireExplicitNullMarking］

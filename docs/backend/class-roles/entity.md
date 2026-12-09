---
type: Convention
title: クラスの役割：Entity
description: 集約の中で識別子を持つ Entity の定義、置き場所と命名、必須の記述、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。集約の中に明細のような識別子を持つ型を作るとき、Entity の状態を変える操作を足すときに読む。
tags: [convention, backend, class-role]
---

# クラスの役割：Entity

Entity は、集約の中で識別子によって区別する型であり、`domain.model` に `public final class` として置く。
等価性は識別子だけで判定し、状態は集約ルートのメソッドを通してだけ変える。
状態を変えるメソッドはパッケージプライベートにする。
役割の決定理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に示す。

## 定義

[集約](aggregate.md)の中には、値が変わっても同じものとして扱う要素がある。
**Entity** は、そのような要素を識別子で区別する型である。
集約の明細（`<Aggregate>Line`）は、数量が変わっても明細番号（`lineNumber`）が同じなら同じ明細である。

集約ルート（`<Aggregate>`）も Entity の一種だが、扱いは[集約](aggregate.md)に示す。
この文書は、集約ルート以外の Entity を扱う。

Entity は[値オブジェクト](value-object.md)ではない。
値オブジェクトはすべての値で等価性を判定し、状態を変えない。

## 置き場所と命名

- 集約ルートと同じ `com.example.demo.<feature>.domain.model` に置く。
- 名前はユビキタス言語の名詞にする（`<Aggregate>Line`）。
  `<Aggregate>LineEntity`、`<Aggregate>LineData` にしない。
- 識別子は集約の中で一意な値にする（`lineNumber`）。
- 状態を変えるメソッドは業務の動詞にし（`changeQuantity`）、アクセサは `get` を付けず record と同じ形にする。

## 必須の記述

- `public final class` にし、アノテーションを付けない。
- コンストラクタは public にし、集約ルートが明細を作るときに呼ぶ。
- 識別子と変わらない値は `private final` フィールドにし、変わる状態（`quantity`）だけを final でないフィールドにする。
- 状態を変えるメソッドは、`/* package */` を付けたパッケージプライベートにする。
  集約ルートだけが、同じパッケージからこのメソッドを呼ぶ。
- `equals` と `hashCode` を識別子だけで実装する。
- クラス、フィールド、コンストラクタ、public メソッドに Javadoc を書く。
- パッケージの `package-info.java` は集約と共有する。

## 依存してよい型、してはいけない型

- **依存してよい型**：`java.lang..`、`java.util..`、`java.math..`、`java.time..` の標準型、`org.jspecify..`、同じ `domain.model` の値オブジェクトと enum。
- **依存してはいけない型**：Spring、jOOQ、jOOQ の生成型、JPA、Jackson の型、`domain.service`、`application`、モジュールルートの型、集約ルート、Repository と外部システムのインタフェース。

## 最小の例と典型的な例

今の本番のコードには、集約ルート以外の Entity がない。
`tenancy` の所属（`TenantMember`）は、識別子を持たず、`Tenant` が一覧ごと置き換える record である。
次の形は、明細を持つ集約を足すときの最小の例である。

```java
package com.example.demo.<feature>.domain.model;

/** <集約>の明細。<集約>の中で明細番号によって識別する。 */
public final class <Aggregate>Line {

  /** <集約>の中の明細番号。 */
  private final int lineNumber;

  /** 数量。 */
  private Quantity quantity;

  /** 明細を作る。 */
  public <Aggregate>Line(final int lineNumber, final Quantity quantity) {
    this.lineNumber = lineNumber;
    this.quantity = quantity;
  }

  /** 数量を変える。集約ルートの changeLineQuantity だけが呼ぶ。 */
  /* package */ void changeQuantity(final Quantity quantity) {
    this.quantity = quantity;
  }

  @Override
  public boolean equals(final Object other) {
    return other instanceof <Aggregate>Line line && lineNumber == line.lineNumber;
  }

  @Override
  public int hashCode() {
    return Integer.hashCode(lineNumber);
  }

  // lineNumber()、quantity() のアクセサも同じ形で書く。
}
```

外からは集約ルートの `changeLineQuantity` だけを呼び、`<Aggregate>Line.changeQuantity` を直接呼ばない。
集約ルートは、状態の switch で変えてよい状態かを確かめてから明細のメソッドを呼ぶ（[集約](aggregate.md)の「遷移と判定」）。

## 対応するテスト

Spring を起動しない JUnit のテストを、Entity と同じパッケージのテストソースに置く（`<Aggregate>LineTest`）。
明細番号が同じで数量が違う明細を等しいとみなすことを確かめる。
状態の変更は、集約ルートの操作として[集約](aggregate.md)のテストで確かめる。

## アンチパターン

- 状態を変えるメソッドを public にし、CommandHandler が `<Aggregate>Line` を直接変える。
  集約ルートの不変条件（受付のときだけ数量を変えられる）を通らずに状態が変わる。
- `equals` と `hashCode` をすべてのフィールドで実装する。
  数量を変えた明細が別の明細になる。
- Entity を record にする。
  record はすべての component で等価性を判定し、状態を変えられない。
- Entity が親の集約ルートをフィールドで持つ。
- Entity ごとに Repository を作る（`<Aggregate>LineRepository`）。

## 作成時のチェックリスト

- [ ] `domain.model` に置き、許可した型だけに依存する（一覧は [ArchUnit の規則](../architecture-tests.md)）。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.domainModelDependsOnlyOnAllowedTypes］
- [ ] `domain.service`、`application`、モジュールルートの型に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.dependenciesPointInward］
- [ ] `public final class` にし、集約の中で一意な識別子を `private final` フィールドに持つ。［自分で点検］
- [ ] `equals` と `hashCode` を識別子だけで実装する。［自分で点検］
- [ ] 状態を変えるメソッドを `/* package */` のパッケージプライベートにし、集約ルートのメソッドから呼ぶ。［自分で点検］
- [ ] Entity 用の Repository を作らない。［自分で点検］
- [ ] クラス、フィールド、コンストラクタ、public メソッドに Javadoc を書く。［自分で点検］
- [ ] 識別子による等価性を、Spring を起動しない JUnit のテストで確かめる。［自分で点検］
- [ ] `domain.model` のパッケージに `@NullMarked` の `package-info.java` がある。［Error Prone で検査：RequireExplicitNullMarking］

---
type: Convention
title: クラスの役割：参照の結果
description: 参照のインタフェースが返すモジュールルートの record（参照の結果）の定義、置き場所と命名、必須の記述、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。参照の結果の record を作るとき、項目を足すときに読む。
tags: [convention, backend, class-role]
---

# クラスの役割：参照の結果

参照の結果は、[参照のインタフェース](feature-queries.md)が返すモジュールルートの record である。
一覧の1行と1件の詳細を別の record にし、内容を表す名前を付ける。
項目は Java の標準型と同じルートの型だけで表す。
役割の決定理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に示す。

## 定義

**参照の結果**（`<QueryResult>`）は、`<Feature>Queries` のメソッドが返す読み取り専用のデータである。
`<Feature>QueryService` が集約から作り、自モジュールの Controller と他モジュールが読む。

参照の結果は集約の写しではない。
読む側が必要とする項目だけを、標準型に直して持つ。
API の応答の形は Presentation の `<QueryResult>Response` が決めるため、参照の結果は JSON の形を決めない。

## 置き場所と命名

- モジュールルート `com.example.demo.<feature>` に置く。
- 名前は内容を表す名詞にする。
  一覧の1行は `MembershipSummary`、1件の詳細は `TenantMembersDetails` のように、機能名に内容を表す語を付ける。
- 結果の一部を表す型は、ネストした record にする（`TenantMembersDetails.Member`）。

## 必須の記述

- `public record` にし、アノテーションを付けない。
- component は Java の標準型（`String`、`int`、`BigDecimal`、`Instant`、`List`）と、同じルートの record と enum だけにする。
- 集約の状態は、Domain の型ではなく、状態の種類の名前（`<aggregate>.state().kind().name()`）の文字列で持つ。
- 状態の名前の文字列と並べて、他モジュールが分岐に使う状態の意味を boolean の項目（`boolean confirmed`）で持つ。
  項目の値は、集約ルートが状態の switch で返す意味（[集約](aggregate.md)の「遷移と判定」）を写す（`<aggregate>.isConfirmed()`）。
- 他モジュールは状態の名前を読まず、意味の項目で分岐する。
  理由と例外は [ADR-075](../../adr/ADR-075-return-state-meaning-in-query-results.md) に示す。
- 一覧の1行と1件の詳細は、集約の `lockNo()` を `long lockNo` に持つ。
  クライアントは、この値を更新の本文で送り返す（[更新の競合制御](../../web-api/optimistic-locking.md)）。
  利用者が判断に使った表示の版を送り返すためであり、更新の直前に版を取り直して差し替えると、ほかの人の更新に気づかず上書きし、楽観的ロックの意味がなくなる。
- テーブル画面のページを返す結果は、そのページの行の `List` と、条件に合う全件の数の `long totalItems` を持つ。
  `shared.paging` の `Page` は標準型ではないので、component に持たない（`moduleApiDoesNotExposeInternalTypes`）。
- `List` の component は、コンパクトコンストラクタで `List.copyOf` に置き換える。
  置き換えないと、`task be-lint` の SpotBugs が `EI_EXPOSE_REP` と `EI_EXPOSE_REP2` を報告する。
- record とネストした record に Javadoc を書く。
- ルートのパッケージの `package-info.java` は[参照のインタフェース](feature-queries.md)と共有する。

## 依存してよい型、してはいけない型

- **依存してよい型**：`java..` の標準型、`org.jspecify..`、同じルートパッケージの record と enum。
- **依存してはいけない型**：Domain の型（`Tenant`、`<Aggregate>State`、`Role`）、`application` の Command と Result、`presentation.web` の Request と Response、jOOQ の生成型、Jackson と Spring の型、他モジュールのルートの型。

## 最小の例と典型的な例

最小の例は、利用者の所属の一覧の1行を表す `MembershipSummary` である（`backend/src/main/java/com/example/demo/tenancy/MembershipSummary.java`）。

```java
package com.example.demo.tenancy;

/**
 * 利用者の所属の参照の結果。
 *
 * @param tenantId 所属するテナントの ID
 * @param tenantName 所属するテナントの名前
 * @param role テナントの中の役割のコード値（ADMIN か MEMBER）
 */
public record MembershipSummary(String tenantId, String tenantName, String role) {}
```

典型的な例は、所属の 1 ページをネストした record で持ち、ロック番号と全件の数を持つ `TenantMembersDetails` である（`backend/src/main/java/com/example/demo/tenancy/TenantMembersDetails.java`）。

```java
package com.example.demo.tenancy;

import java.util.List;

/**
 * テナントの所属の一覧の参照の結果。
 *
 * @param lockNo テナントのロック番号。所属を変える操作の本文で送り返す
 * @param members 読んだページの、所属している利用者。所属した順に並ぶ
 * @param totalItems テナントに所属している利用者の全件の数
 */
public record TenantMembersDetails(long lockNo, List<Member> members, long totalItems) {

  /** 一覧を変更できないリストとして持つ。 */
  public TenantMembersDetails {
    members = List.copyOf(members);
  }

  /**
   * 所属している利用者と、その役割。
   *
   * @param userId 利用者の ID
   * @param role テナントの中の役割のコード値（ADMIN か MEMBER）
   */
  public record Member(String userId, String role) {}
}
```

Controller は `TenantMembersDetailsResponse.from(details)` で応答に変換し、他モジュールは `TenantMembersDetails` をそのまま読む。

## 対応するテスト

専用のテストは作らない。
ArchUnit が形を検査し、この record を使う側のテストが中身を確かめる。

## アンチパターン

- 集約（`Tenant`）や値オブジェクト（`UserId`）をそのまま component に持つ。
  読む側が Domain に依存する。
- 一覧と詳細を一つの `TenantDto` や `TenantView` で兼ね、一覧では使わない項目を空にする。
- Jackson のアノテーションを付けて API の応答に兼用する。
  応答の形を変えると、他モジュールとの契約も変わる。
- 状態を Domain の `<Aggregate>State` か `<Aggregate>State.Kind` で持つ。
- 他モジュールが状態の名前の文字列を比べて分岐する。
- QueryService が状態の種類と比べて意味の項目を作る（`<aggregate>.state().kind() == <Aggregate>State.Kind.CONFIRMED`）。
- `List` の component をコピーせずに持つ。

## 作成時のチェックリスト

- [ ] モジュールルートの record にする。［ArchUnit で検査：ClassRoleArchTest.moduleRootTypesAreRecordsEnumsOrQueries］
- [ ] component は Java の標準型と同じルートの型だけにする。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.moduleApiDoesNotExposeInternalTypes］
- [ ] 一覧の1行と1件の詳細を別の record にし、内容を表す名前を付ける。［自分で点検］
- [ ] 結果の一部はネストした record にする。［自分で点検］
- [ ] 状態は、状態の種類の名前（`state().kind().name()`）の文字列で持つ。［自分で点検］
- [ ] 他モジュールが分岐に使う状態の意味を boolean の項目で持ち、集約ルートの `is<意味>()` の値を写す。［自分で点検］
- [ ] 他モジュールに状態の名前を読ませない。［ArchUnit で検査：ClassRoleArchTest.queryResultStatusIsNotReadByOtherModules］
- [ ] 一覧の1行と1件の詳細に `long lockNo` を持つ。［自分で点検］
- [ ] `List` の component をコンパクトコンストラクタで `List.copyOf` に置き換える。［自分で点検］
- [ ] アノテーションを付けない。［自分で点検］
- [ ] record とネストした record に Javadoc を書く。［自分で点検］
- [ ] ルートのパッケージに `@NullMarked` の `package-info.java` がある。［Error Prone で検査：RequireExplicitNullMarking］

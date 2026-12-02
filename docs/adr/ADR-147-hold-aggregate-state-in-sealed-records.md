---
type: ADR
title: 'ADR-147: 集約の状態を sealed interface の record で持ち、遷移を集約ルートの switch 式に書く'
description: 集約ルートを可変の final class のままにし、状態をデータのない状態も含めて sealed interface の record で持ち、状態の種類を入れ子の enum Kind にし、遷移と状態による判定を集約ルートの default のない switch 式に書き、domain.model に @Nullable のフィールドと状態の enum を置かない決定。状態ごとに集約の型を分ける形（typestate）を採らない理由を残す。
tags: [adr, backend, domain, type-system]
---

# ADR-147: 集約の状態を sealed interface の record で持ち、遷移を集約ルートの switch 式に書く

## Status

Proposed

## Date

2026-12-02

## Context

集約の状態は、enum のフィールドと、状態を比べるガードで持っている（`Order` の `OrderStatus` と `ensureDraft()`、`Product` の `SalesStatus`、`Payment` の `PaymentStatus`）。
[バックエンドの型の設計規約](../backend/java-type-modeling.md)は、場合分けを sealed interface と record で表すとしつつ、集約の状態遷移には使わないとしている。
この除外は規約の 1 行にあり、理由を残した ADR はない。

この形には、状態ごとに持つデータが増えたときの崩れがある。
`Payment` は、受付と拒否のときだけある決済代行の識別子を `@Nullable GatewayPaymentCode` で持ち、読む側が null を確かめる（`PaymentQueryService.toSummary`）。
確定の時刻、取消の理由、出荷の追跡番号のような状態ごとのデータを足すと、`@Nullable` のフィールドが状態の数だけ並び、どの状態で値があるかはコメントにしか書けない。
状態を比べるガード（`status != OrderStatus.DRAFT`）は、状態を足しても足し忘れがコンパイルを通る。

関数型ドメインモデリング（Wlaschin『Domain Modeling Made Functional』）の、状態ごとに集約の型を分ける形（typestate）も比べた。
比べ方は次のとおりである。

- 3 つの設計を別々のエージェントに最も強い形で作らせ、別のエージェントに採点させた。
  採点は、この ADR の形が 25 点、typestate が 22 点、この ADR の形の変形（ガードを `requireDraft()` で書く）が 19 点（30 点満点）だった。
- typestate とこの ADR の形で、新しいエージェントに次の 2 つの課題を 3 回ずつさせ、隠したテストで採点した。
  1 つ目は出荷の状態を足す課題、2 つ目は追跡番号の変更、確定と出荷の同時の実行、取消の遷移元の変更を足す課題である。
  12 回とも 1 回目のコンパイルで成功し、隠したテスト（16 または 17 項目と、29 項目）にすべて通った。
  `Order.java` は、typestate で 214 行から 351 行に、この ADR の形で 176 行から 192 から 201 行になった。
  この ADR の形では、3 回中 2 回が確定と出荷の手順を CommandHandler に書き、3 回とも取消できない理由の名前を `NOT_DRAFT` のまま残した。

typestate は、遷移の前の値の保存、遷移元の誤り、状態に合わない操作をコンパイルで止められる。
その代わりに、共通の値の型（`Header`）、遷移の結果の型（`Transition`）、遷移元の組ごとの型と絞り込みのメソッド（`requireDraft()`、`requireCancellable()`）が要る。
遷移元の組の規則は `implements` と絞り込みの switch の 2 か所に書かれ、食い違ってもコンパイラは止めない。
共通の値は遷移のたびに写す。Java の record には変える値だけを書く構文がない。
読み直した集約の保存と遷移元の誤りは、この ADR の形ではテストでしか止まらない。
このリポジトリの操作はほぼすべて DB から読んだ集約に対するもので、状態は実行時まで分からない。そのため typestate でも、CommandHandler の入口では実行時の 422 になる。

提案の後、実装に合わせて Decision の次の点を書き直した。

- 失敗の理由の名前の規則を、API の problem type を変えないよう、新しく足す理由に限った。
- `Kind` から record を作る switch を、Command で状態の種類を受け取る CommandHandler にも置くとした（商品の登録）。
- 状態の record がメソッドを持たないことを、ArchUnit で検査するとした。

## Decision

- 集約ルートは、今までどおり可変の `public final class` にし、`Versioned`、`ensureLockNo`、Repository の `update(集約)` を変えない。
  状態ごとに集約の型を分けない。
- 状態は、集約ごとに 1 つの sealed interface と、その中に入れ子にした record で持つ。
  データのない状態も空の record にし、状態を enum で表さない。
  集約ルートは、状態を `private` の 1 つのフィールドに持つ。
  状態を変える集約（注文）ではこのフィールドを final にせず、作ったあと変えない集約（決済記録、商品）では final にする。
- 状態ごとのデータは、その状態の record の component にする。
  どの状態にもある値（ID、明細、ロック番号）は、集約ルートのフィールドにする。
  `domain.model` の型に `@Nullable` のフィールドを置かない。
- 状態の種類（データを持たない名前）は、状態の sealed interface に入れ子にした `enum Kind` にする。
  record から種類への対応は、sealed interface の default メソッド `kind()` の switch 式 1 つに書き、状態の record はメソッドを持たない。
  `Kind` の定数の名前は、DB の状態の列の値と API の状態の文字列にそのまま使う。
  `kind()` を呼ぶのは、Repository の実装と `*QueryService` だけにする。
- 状態の遷移は、集約ルートのメソッドの中の `state = switch (state) { ... }` 1 文で書く。
  状態を変えない判定（明細を変えられるか、確定済みか）も、状態の switch で書く。
  `isConfirmed()`、`isOnSale()` のように他モジュールに返す状態の意味も、この判定に含む（[ADR-075](ADR-075-return-state-meaning-in-query-results.md)）。
  switch には `default` を書かず、許さない状態も case に並べて例外を投げる。
  `==`、`!=`、`instanceof`、`equals`、`kind()` で状態を判定しない。
- 複数の遷移を組み合わせる業務の操作（確定と出荷を一度に行う）は、集約ルートのメソッドにする。
  CommandHandler は、同じ集約の状態を変えるメソッドを 1 回だけ呼ぶ。
- 新しく足す、許さない状態を拒む失敗の理由は、拒む条件を表す名前にする（取消できない状態なら `NOT_CANCELLABLE`）。
  既存の理由（`OrderFailure.NOT_DRAFT`）は、名前が API の problem type（`/problems/ordering/not-draft`）になっており、変えると API の契約を壊すため、名前を変えない（[ADR-127](ADR-127-derive-problem-types-from-failure-reasons.md)）。
- Repository の実装は、状態を列に書くときに record パターンで分解し、列から状態を戻すときに `Kind` の switch で record を作る。
  Command で状態の種類を受け取る CommandHandler も、同じ形の switch で record を作る。
  集約の `restore` は、組み立てた状態を受け取る。
  `restore` を呼ぶのは Repository の実装だけにする。
- 状態の遷移の表のテストは、`Kind` の switch 式で、操作ごとに許す状態を書く。
  状態を足すと、テストもコンパイルで止まる。
- 次の規則を機械で検査する。
  - `domain.model` の `@Nullable` のフィールド：PMD の XPath の規則。
  - `domain.model` の、名前が `Status` か `State` で終わる enum：ArchUnit。
  - `kind()` の呼び出し元：ArchUnit。
  - `restore` の呼び出し元：ArchUnit。
  - 状態の record のメソッド：ArchUnit。
  - 状態の switch の `default`：既存の PMD の `NoDefaultInPatternOrEnumSwitch`。
  - 状態の switch の網羅：javac。

## Consequences

### Positive

- 状態ごとのデータが状態の record にしかなく、「確定なのに確定の時刻がない」状態を作れない。
  `Payment` の `@Nullable` の決済代行の識別子と、読む側の null の確認がなくなる。
- 状態を足すと、遷移、判定、Repository の読み書き、遷移の表のテストの switch がすべてコンパイルで止まり、操作ごとに新しい状態の扱いを決めさせる。
- 「この操作はどの状態でできるか」が、操作のメソッドの switch の 1 行で読める。
- 集約ルート、CommandHandler、Repository、`TableWriter` の形は今のままで、楽観的ロックの規則と検査を作り直さない。
- 集約の形が 1 つに決まり、データのない状態かどうかを人やエージェントが判断しない。

### Negative

- データのない状態だけの集約（`Product`）でも、空の record と `Kind` を書く。enum より行が増え、得るのは形がそろうことだけである。
- 状態と種類の 2 つの名前を持つ。`Kind` と record の取り違え（`CONFIRMED` の列から `Cancelled` を作る）は、型では止まらず、状態ごとに保存して読み直す Repository のテストで止める。
- 読み直した集約の保存と、許す遷移元の誤り（下書きと確定の両方から確定できる）は、コンパイルで止まらない。CommandHandler の振る舞いのテストと遷移の表のテストで止める。
- 状態を足すと、状態で振る舞いが変わる操作の数だけ switch を直す。コンパイラが場所を指すが、手間は減らない。
  エージェントは、コンパイラが求める判断を機械的に埋めることがある（出荷を足したとき、3 回とも `isConfirmed()` の出荷を `false` にした）。
- `kind()` の呼び出し元の検査と名前による enum の検査は、名前を外せば抜けられる。

### Neutral

- 既存の `Order`、`Product`、`Payment` を書き換え、[バックエンドの型の設計規約](../backend/java-type-modeling.md)と[クラスの役割：集約](../backend/class-roles/aggregate.md)を書き換える。
- `Payment` は、請求の結果の sealed interface `ChargeOutcome` を状態として持つ。
- 状態ごとの列の持ち方（NULL か既定値か、状態と列の組の CHECK 制約）は、PostgreSQL の規約で別に決める。
- 状態の値（record）をそのまま JSON にするときは、型の情報の扱いを別に決める。今の Response とイベントは種類を文字列で持つため、影響しない。

## Alternatives Considered

### 選択肢1: 今のまま enum のフィールドとガードで持つ

- **Description**：状態を enum のフィールドで持ち、状態固有のデータは `@Nullable` のフィールドで持つ。
- **Pros**：一般的な Spring と DDD の例と同じで、書く量が最も少ない。
- **Cons**：状態固有のデータが増えるほど `@Nullable` のフィールドが並び、状態と値の組み合わせを型で縛れない。`!=` のガードは状態の足し忘れを止めない。

### 選択肢2: データを持つ状態が現れるまで enum のままにする

- **Description**：状態にデータがない集約は enum、データを持つ状態が現れたら sealed interface に移す。`@Nullable` のフィールドの禁止で移行を強制する。
- **Pros**：データのない集約の書く量が少ない。
- **Cons**：状態の表し方が 2 つになり、規約と検査が 2 通り要る。どちらの形かを、集約ごとに人とエージェントが判断する。

### 選択肢3: 状態ごとに集約の型を分ける（typestate）

- **Description**：集約を sealed interface にし、状態の record を集約そのものにする。遷移は遷移元の record のメソッドで、結果の型 `Transition<To>` を返す。Repository の `update` は `Transition` だけを受け取る。共通の値は private のコンストラクタの `Header` に持つ。
- **Pros**：遷移の前の値の保存、読み直した集約の保存、遷移元の誤り、ドメインの中の状態に合わない操作を、javac が止める。エージェントの出力も 3 回とも同じ形になった。
- **Cons**：`Header`、`Transition`、遷移元の組ごとの sealed interface と `require` のメソッドが増える。遷移元の組の規則を `implements` と `require` の 2 か所に書き、食い違いをコンパイラが止めない。共通の値を遷移のたびに写す。`restore` の引数が状態ごとの列の数だけ `@Nullable` で増える。Repository と `TableWriter` の契約と、楽観的ロックの検査を作り直す。古い途中の値から遷移して変更を失う誤りは、typestate でも止まらない。

### 選択肢4: 遷移のガードを `require<状態>()` で書く

- **Description**：この ADR の形のまま、遷移を `requireDraft(); state = new Confirmed(at);` と書き、許す状態だけを名指しする。
- **Pros**：状態を足しても既存の遷移を書き換えず、新しい状態は既定で拒まれる。
- **Cons**：状態を足したときに、既存の操作でその状態を許すかをコンパイラが問わない。判断の漏れを遷移の表のテストだけに頼る。

### 選択肢5: 状態の record が `kind()` をそれぞれ実装する

- **Description**：各 record が自分の `Kind` を返す。
- **Pros**：record を読めば列の値が分かる。
- **Cons**：record がメソッドを持ち、「状態の record はデータだけ」を検査できない。対応が record ごとに散る。

### 選択肢6: 種類をクラス名から作る

- **Description**：`getClass().getSimpleName()` を列の値にし、`Kind` を作らない。
- **Pros**：型が 1 つ減る。
- **Cons**：record の名前を変えると DB の値が変わる。検索の条件を網羅の switch で扱えない。

## References

- [バックエンドの型の設計規約](../backend/java-type-modeling.md)
- [クラスの役割：集約](../backend/class-roles/aggregate.md)
- [ADR-050: バックエンドのクラスの役割と命名を定める](ADR-050-define-backend-class-roles-and-naming.md)
- [ADR-075: 他モジュールが分岐に使う状態の意味を、状態を持つモジュールが参照の結果の boolean で返す](ADR-075-return-state-meaning-in-query-results.md)
- [ADR-127: 失敗の理由の enum から problem type と title のキーを作る](ADR-127-derive-problem-types-from-failure-reasons.md)
- [ADR-054: 楽観的ロックの競合を lock_no の条件と更新件数で判定し、業務テーブルの INSERT と UPDATE を集約の宣言から TableWriter が書く](ADR-054-detect-optimistic-lock-conflicts-by-update-count.md)
- Scott Wlaschin, *Domain Modeling Made Functional*, Pragmatic Bookshelf, 2018

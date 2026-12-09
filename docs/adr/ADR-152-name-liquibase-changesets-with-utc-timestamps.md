---
type: ADR
title: 'ADR-152: Liquibase の changeset の名前を UTC の日時の接頭辞にし、main の最後の changeset より後に並べる'
description: changeset のファイル名を連番から名前を付ける時点の UTC の日時の接頭辞に変え、足す changeset を main の最後の changeset より後に並べ、今より 1 日を超えて後の日時の名前を止める決定。並行するブランチの番号の取り合いをなくし、新しい DB と適用済みの DB の適用順の食い違いを検査で止める。
tags: [adr, backend, database, liquibase, migration]
---

# ADR-152: Liquibase の changeset の名前を UTC の日時の接頭辞にし、main の最後の changeset より後に並べる

## Status

Proposed

## Date

2026-12-09

## Context

changeset のファイル名は `NNN-kebab-case.yaml` の連番だった。
並行するブランチが同じ番号を取ると、後から merge する側が番号を付け直す必要があった。

changelog は `includeAll` で changeset をファイル名の順に適用する。
新しい DB はファイル名の順に、main で適用済みの DB は merge の順に changeset を適用する。
そのため、main の最後の changeset より前に並ぶ名前の changeset を足すと、2 つの DB で適用順が食い違う。
この食い違いは、連番でも日時でも、名前の付け方だけでは防げない。

名前を変えると、すでにある DB はすべて作り直す必要がある。
[ADR-151](ADR-151-remove-sample-features-and-reset-the-liquibase-baseline.md) の基準の作り直しで DB をすべて作り直すので、名前はその変更で変える。

## Decision

- changeset のファイル名を `yyyyMMddHHmmss-kebab-case.yaml` にし、先頭の 14 桁は名前を付ける時点の UTC の日時（`date -u +%Y%m%d%H%M%S`）にする。
  changeset の `id` は、ファイル名から拡張子を除いた値にする。
- 足す changeset の名前は、main の最後の changeset より後に並べる。
  ブランチを作った後に main へ新しい changeset が入ったら、merge の前に自分の changeset の名前を付け直す。
  main に入った changeset の名前は変えない。
- 今より 1 日を超えて後の日時の名前は止める。
  未来の日時の名前が main に入ると、その日時を過ぎるまで、名前を付ける時点の日時で足す changeset がすべてその前に並び、前の規則で止まる。
  1 日は、名前を付けた端末の時計のずれの分である。
- 形式、暦にない日時、日時の重なり、未来の日時は `ChangesetLintTest`（M16）が、名前の順は `task applied-changesets-check` が止める。
  検査の仕組みは [DB マイグレーション規約](../database/migrations.md#changesetのidとファイル名)にある。

## Consequences

### Positive

- 並行するブランチが changeset の番号を取り合わない。
- 新しい DB と適用済みの DB の適用順の食い違いを、merge の前に検査で止める。

### Negative

- ブランチを作った後に main へ新しい changeset が入ったら、merge の前に名前を付け直す手間がかかる。
- 名前の順の検査は、手元ではブランチを切った点、Pull Request の CI では CI を流した時点の main、main への push の CI では 1 つ前の main の commit と比べる。
  main の保護は merge の前に最新の main で CI を流し直すことを求めないので、2 つの Pull Request が互いの入る前の main で通った CI のまま merge されると、食い違いは merge の後の main への push の CI で初めて見つかる。
- 名前が連番より長い（14 桁）。

### Neutral

- 日時は名前の順を決めるためだけに使い、changeset を作った日時の記録にはしない。
  付け直した名前は、作った日時ではなく、付け直した日時を持つ。

## Alternatives Considered

### 選択肢1: 連番を残す

- **Description**：`NNN-kebab-case.yaml` のまま、足す changeset の番号を main の最後の番号より大きくする。
- **Pros**：名前が短い。
- **Cons**：並行するブランチが同じ番号を取り合い、後から merge する側が番号を付け直すため採らない。
  適用順の食い違いを止めるには、日時と同じ名前の順の検査が要る。

### 選択肢2: master の changelog に changeset を 1 行ずつ並べる

- **Description**：`includeAll` をやめ、`db.changelog-master.yaml` に `include` を適用の順に書く。
- **Pros**：適用の順を一覧の順で明示でき、名前に順序を持たせなくてよい。
- **Cons**：並行するブランチがすべて一覧の末尾を書き換えるので、changeset を足すたびに衝突するため採らない。

### 選択肢3: 未来の日時の名前を止めない

- **Description**：形式と暦と重なりだけを検査し、日時が今より後かは見ない。
- **Pros**：検査が時計を読まない。
- **Cons**：未来の日時の名前が 1 つ main に入ると、その日時を過ぎるまで後の changeset がすべて名前の順の検査で止まるため採らない。

## References

- [ADR-151: 参照業務機能を消し、DB とリスナーの検査をテスト専用の harness モジュールで続け、Liquibase の基準を一度だけ作り直す](ADR-151-remove-sample-features-and-reset-the-liquibase-baseline.md)
- [DB マイグレーション規約](../database/migrations.md)
- Liquibase `includeAll`: <https://docs.liquibase.com/reference-guide/changelog-attributes/includeall>

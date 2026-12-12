---
type: ADR
title: 'ADR-159: docs がこのリポジトリの Issue、PR、commit を出典にしない'
description: このリポジトリをテンプレートにした組織の docs で、出典が指す先がなくなることを避けるため、docs が自リポジトリの Issue、PR、commit を URL でも番号でも指さないと決める。
tags: [adr, docs, template, governance]
---

# ADR-159: docs がこのリポジトリの Issue、PR、commit を出典にしない

## Status

Proposed

## Date

2026-12-12

## Context

このリポジトリはテンプレートで、さまざまな組織が「Use this template」で自分のリポジトリを作る。
「Use this template」は、ファイルだけを写す。
Issue、PR、タグ、commit の履歴は、派生のリポジトリに引き継がれない。

docs には、このリポジトリの Issue、PR、commit、blob を指す URL が 272 か所（異なる宛先は 136）ある（2026-12-12 の `git grep`、CHANGELOG を除く）。
ADR の本文には、`#681` のように番号だけで出典を示す書き方もある。
156 本の ADR のうち、63 本が Issue を参照している。

派生のリポジトリで、これらは次のように読まれる。

- URL は、元のリポジトリの Issue を指す。
  元のリポジトリを Organization に移す、非公開にする、消すと、読めなくなる。
- 番号は、派生のリポジトリ自身の Issue の番号と取り違えられる。

[ADR の運用ルール](conventions.md)は、ADR を判断の理由を残す文書と定める。
読み手は、Issue を開かなくても理由が分かる必要がある。
実際に、ADR の Context には、事実、実測値、結論が書いてある。
Issue は出典として添えてあるだけの箇所が大半である。

## Decision

`docs/` の文書は、このリポジトリの Issue、PR、commit、compare、blob、tree を URL で指さず、`#番号` でも出典を示さない。
読み手が理由を理解するのに必要な事実、実測、結論は、本文に書く。

次のものは対象にしない。

- 依存するライブラリなど、ほかのリポジトリの Issue や PR への URL。
- `docs/` の外のファイル（`SECURITY.md`、Issue テンプレートの連絡先、SPA の docs へのリンクは、派生のリポジトリが書き換える場所として別に扱う）。

`tooling/docs-links/docs-links.mjs` が、`docs/` の違反を `task okf-check` で失敗にする。
既存の違反は `self-reference-baseline.txt` にファイルと違反の行数で載せる。
行数が一覧と違えば、増えても減っても検査が失敗にするので、一覧のファイルに新しい参照を足せず、減らした人が一覧を直す。

Accepted の ADR から、リンクと番号を消し、本文を整える編集は、Decision を書き換えない編集として許す。
`Amended by` は要らない。

## Consequences

### Positive

- 派生のリポジトリの docs が、元のリポジトリの Issue に頼らずに読める。
- 元のリポジトリを移す、畳む場合でも、docs の出典が切れない。
- 番号を派生のリポジトリの Issue と取り違えない。

### Negative

- Issue に残る議論の詳細へ、docs から辿れなくなる。
  commit のメッセージと PR には Issue の番号が残るので、このリポジトリの履歴からは辿れる。
- 既存の ADR で、Issue の内容を本文へ書き写す作業が要る。
- 一覧の行数を書き換えれば、新しい参照も通る。
  一覧の差分は、レビューで確かめる。

### Neutral

- リポジトリを Organization に移すこと、派生のリポジトリが守る手順は、別の判断として扱う。
- `research/*` ブランチの調査記録は、docs へ取り込むかどうかを別に決める。

## Alternatives Considered

### 選択肢1: リンクを残し、リポジトリを Organization に移して GitHub の転送に頼る

- **Description**：URL を書き換えず、リポジトリの移転後も旧 URL の転送で動かす。
- **Pros**：書き換えの作業がない。
- **Cons**：派生のリポジトリは、元のリポジトリが残る限り、Issue の内容を別のリポジトリに頼る。
  番号の取り違えも残る。
  移転は、別の判断として行う。

### 選択肢2: Issue と PR を書き出して、リポジトリか Release に添える

- **Description**：Issue と PR を定期的に Markdown か JSON にして残す。
- **Pros**：Issue の議論が消えない。
- **Cons**：派生のリポジトリの番号との取り違えは解けない。
  書き出しを保つ手間がかかる。

### 選択肢3: URL だけを消し、番号を残す

- **Description**：`issue #681` のような番号は、出典の目印として残す。
- **Pros**：書き換えが小さい。
- **Cons**：派生のリポジトリで、自分たちの Issue の同じ番号と取り違える。

### 選択肢4: URL の先頭を設定にして、派生のリポジトリが書き換える

- **Description**：docs の URL を共通の変数にして、派生のリポジトリが差し替える。
- **Pros**：リンクの形を保てる。
- **Cons**：派生のリポジトリに、差し替える先の Issue がない。
  Markdown に変数の仕組みを足す必要がある。

## References

- [ADR の運用ルール](conventions.md)
- [docs文書の作成と変更](../knowledge/documentation-authoring.md)
- [Lint・テストのリファレンス](../tooling/lint-and-test.md)

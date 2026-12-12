---
type: Convention
title: ADR の運用ルール
description: ADR を作る基準、記録先、書式、採番、ライフサイクル、規約文書との同期を定める運用ルールの正文。
tags: [adr, convention, governance]
---

# ADR の運用ルール

## 要約

- 後戻りしにくい判断、複数のモジュールに影響する判断、議論のあった判断は Architecture Decision Record（ADR）に残す。
- ADR は判断を提案または実装する時点で Proposed として起こし、事後の文書化にしない。
- このルールは人にもエージェントにも適用する。
- ADR は `docs/adr/` に置き、書式は [ADR テンプレート](adr-template.md) に揃え、追加したら [ADR インデックス](index.md) に 1 行加える。
- ADR が Accepted または Superseded になったら、対応する docs の規約文書を同じ変更で更新する。
- ADR と docs は、このリポジトリの Issue、PR、commit を出典にせず、理由を本文に書く。

## ADR を作る基準

次のいずれかに当てはまる判断を ADR にする。

- 実装後に戻しにくい（DB、API 契約、フレームワーク、言語、認証方式など）。
- 複数のモジュールやチームに影響する。
- コスト、性能、セキュリティに大きく影響する。
- 議論や異論があった（合意形成の理由を残す価値がある）。
- 過去のアーキテクチャ方針を変更する。

## ADR を作らないもの

- 変数名やコード整形などの日常的な実装選択。
- 自明に可逆な決定。
- すでに docs の規約文書に定められている標準。

## 記録先

プロジェクト横断の判断とワークフロー外の判断を `docs/adr/` に記録する。
技術選定、全体のアーキテクチャ、時刻や認証の方針などが該当する。
判断の根拠を会話やコミットメッセージだけに残して、ADR を省略しない。

## 書式

書式は [ADR テンプレート](adr-template.md) に揃え、新しいテンプレートを作らない。
見出し構成は Status / Date / Context / Decision / Consequences / Alternatives Considered / References とする。

## 採番とファイル名

- 番号は連番（ADR-001、ADR-002、…）で、廃止しても再利用しない。
- ファイル名は `ADR-NNN-<kebab-case-title>.md` とする。
- 追加したら [ADR インデックス](index.md) に、状態と日付を添えて 1 行加える。
- 番号の重複、索引の欠落、索引と本文の状態と日付の不一致、リンクのラベルと宛先の番号の不一致、`Amended by` の相互リンクと索引の表示の欠落は、`task okf-check`（`adr-lint`）が失敗にする。
- 番号の欠けは警告にとどめる。

## ライフサイクル

- 状態は Proposed、Accepted、Deprecated、Superseded で管理する。
- 新しい決定は実装前に Proposed として起こし、Pull Request でコードと一緒にレビューする。
- Proposed の間は、同じ版のまま Decision を書き直してよく、書き直した理由を Context に残す。
- 置き換えるときは、新旧の ADR を `Superseded by ADR-NNN` で相互リンクする。
- Accepted の ADR の一部だけを後の ADR で改めるときは、次のとおり書く。
  - 旧 ADR の Status の下に `Amended by [ADR-NNN](ADR-NNN-....md)：改める内容` を書く。複数あるときは1行に1件書く。
  - 新 ADR の本文から旧 ADR へリンクする。
  - 索引の行は `（Accepted, Amended by ADR-NNN, 日付）` とし、複数あるときは `Amended by` を件ごとに繰り返す。
  - 旧 ADR の状態は Accepted のままにし、Decision を書き換えない。
  - 新 ADR が Proposed の間から書いてよい。
- 全面的に改めるときは `Amended by` ではなく `Superseded by ADR-NNN` を使う。
- Proposed の ADR を改めるときは、`Amended by` を使わず Decision を直接書き直す。

## 規約文書との同期

ADR は判断の理由を記録し、規約文書は現行のルールと検査方法を記録する（[ADR-038](ADR-038-route-steering-to-docs-knowledge.md)）。

- ADR が Accepted または Superseded になったら、対応する docs の規約文書を同じ変更で更新する。
- 規約文書は理由を ADR へリンクし、理由を重複して書かない。

## 出典の書き方

ADR と docs は、このリポジトリの Issue、PR、commit、compare、blob、tree を URL で指さず、`#番号` でも出典を示さない（[ADR-159](ADR-159-forbid-self-repo-references-in-docs.md)）。
このリポジトリをテンプレートにした組織の docs では、URL が元のリポジトリを指し、番号が自分たちの Issue と取り違えられるためである。

- 判断に必要な事実、実測、結論は、Context と Alternatives Considered に書く。
  Issue の議論を読まないと理由が分からない状態にしない。
- 出典を示したいときは、別の ADR や docs の文書へ相対パスでリンクする。
  依存するライブラリなど、ほかのリポジトリの Issue は URL で引いてよい。
- Accepted の ADR からリンクと番号を消し、本文を整える編集は、Decision を書き換えない編集なので `Amended by` を要さない。
- `task okf-check` の `docs-links-check` が、この規則を破る行を失敗にする。
  既存の違反は `tooling/docs-links/self-reference-baseline.txt` にファイル単位で載っていて、減らすだけにする。

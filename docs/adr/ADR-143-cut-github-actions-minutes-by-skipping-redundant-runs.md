---
type: ADR
title: 'ADR-143: 重複する実行を省いて GitHub Actions の実行時間を減らす'
description: 必須でない重い検査（E2E、CodeQL、PR の mutation test）を Draft と release-please の PR で動かさず Ready for review で動かし、main への push の CodeQL をやめ、PR の CodeQL を対象のパスに絞る決定。
tags: [adr, ci, github-actions, cost]
---

# ADR-143: 重複する実行を省いて GitHub Actions の実行時間を減らす

## Status

Proposed

## Date

2026-12-01

## Context

2026-11 の GitHub Actions の実行時間は 58,168 分だった。
2026-11-26 から 12-01 の実行 1,000 件を所要時間で集計すると、約 4,200 分のうち次が大きかった。

| 検査                                          | 回数 | 所要時間（分） |
| --------------------------------------------- | ---- | -------------- |
| Mutation Testing（main への push）            | 20   | 1,710          |
| CI（feature の PR）                           | 53   | 356            |
| E2E（feature の PR）                          | 45   | 306            |
| CodeQL（feature の PR）                       | 53   | 212            |
| Mutation Testing（feature の PR）             | 33   | 209            |
| CodeQL（main への push）                      | 32   | 124            |

PR は開発中の push ごとに、必須でない E2E、CodeQL、mutation test を動かす。
[Draftからマージまで](../pull-request/review-request-and-merge.md)は、Ready for review にする前に CI と差分の確認を終えるとしており、Draft の途中の結果は読まれない。
release-please の PR は、main に入った変更のバージョンと CHANGELOG を更新するだけで、コードを変えない。
main への push の CodeQL は、PR で解析した内容を squash merge で再解析する。
必須チェックは `CI gate`、`Validate PR title`、`Check API contract 🔀`、`Detect API contract changes` の 4 つで（`.github/rulesets/main.json`）、E2E、CodeQL、mutation test は含まない。
そのため、これらを飛ばしても merge の条件は変わらない。

main への push の mutation test は [ADR-076](ADR-076-run-mutation-tests-per-change-and-tighten-coverage-gates.md) で週 1 回の schedule に改めた。

dep-scan と Trivy の main への push は 1 回約 2 分で、5 日間で合わせて約 190 分にとどまるため、頻度を変えない。

## Decision

次の 3 つで、重複する実行を省く。

- E2E、CodeQL、PR の mutation test は、Draft の PR と、ブランチ名が `release-please--` で始まる PR で動かさない。
  `pull_request` の `types` に `ready_for_review` を足し、Ready for review にした時点で動かす。
  必須の `CI gate` は Draft でも動かす。
- main への push の CodeQL をやめる。PR と週次の schedule で解析する。
- PR の CodeQL は、`backend/**`、`frontend/**`、`.github/workflows/**`、`.github/actions/**` を変える PR だけで動かす。

## Consequences

### Positive

- Draft の途中の push で、E2E、CodeQL、mutation test が動かない。
- main への push の CodeQL（5 日間で約 124 分）がなくなる。

### Negative

- E2E、CodeQL、mutation test の失敗は、Ready for review にした後に分かる。
  失敗したら Draft に戻して直す。
- main の Code Scanning の alert の状態は、最大 1 週間（週次の schedule まで）古くなる。
- PR の CodeQL が動かないパスの変更（docs、`docker/**`、ルートの設定など）は、CodeQL の対象外になる。

### Neutral

- 必須チェックを変えないので、ruleset と branch protection は変更しない。
- 削減の効果は、翌週の Billing の usage で測る。

## Alternatives Considered

### dep-scan と Trivy の main への push を日次の schedule に寄せる

- **Description**：main への push をやめ、日次の schedule だけにする。
- **Pros**：push ごとの実行がなくなる。
- **Cons**：5 日間で合わせて約 190 分で、全体の約 3% にとどまる。検査が最大 1 日遅れる。

### Draft の PR を含めて全検査を動かし続ける

- **Description**：今のまま、Draft の push ごとに全検査を動かす。
- **Pros**：失敗に早く気づく。
- **Cons**：Draft の途中の結果は読まれず、同じ PR で何度も動く。

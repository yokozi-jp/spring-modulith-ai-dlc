---
type: ADR
title: 'ADR-143: 重複する実行を省いて GitHub Actions の実行時間を減らす'
description: 必須でない重い検査（E2E、CodeQL、PR の mutation test）を Draft と release-please の PR で動かさず Ready for review で動かし、main への push の CodeQL をやめ、PR の CodeQL から docs だけの変更を除く決定。
tags: [adr, ci, github-actions, cost]
---

# ADR-143: 重複する実行を省いて GitHub Actions の実行時間を減らす

## Status

Proposed

## Date

2026-12-01

## Context

2026-11 の GitHub Actions の実行時間は 58,168 分だった。
2026-11-26 から 2026-12-01 の実行 1,000 件を、開始から更新までの時間で集計すると、合計は約 4,060 分だった。
この集計は壁時計の時間で、請求の分数とは一致しない。請求は job ごとに分単位で切り上げて足す。
必須でない 3 つの検査の内訳は次のとおりである。

| 検査                                          | 回数 | 所要時間（分） |
| --------------------------------------------- | ---- | -------------- |
| E2E（PR）                                     | 64   | 389            |
| CodeQL（PR）                                  | 64   | 261            |
| Mutation Testing（PR）                        | 43   | 219            |
| CodeQL（main への push）                      | 32   | 124            |

PR の 3 つの検査は、開発中の push ごとに動く。
[Draftからマージまで](../pull-request/review-request-and-merge.md)は、Ready for review にする前に CI と差分の確認を終えるとしており、Draft の途中の結果は読まれない。
release-please の PR は、バージョンと CHANGELOG を更新する PR で、`release-please-config.json` の `extra-files` が `backend/build.gradle` も書き換える。
そのため `backend/**` の変更として E2E と mutation test の path filter に一致するが、コードの内容は変わらない。
この 5 日間の release-please の PR では、E2E が 83 分、CodeQL が 49 分、mutation test が 10 分だった。
main への push の CodeQL は、PR で解析した内容を squash merge で再解析する。
必須チェックは `CI gate`、`Validate PR title`、`Check API contract 🔀`、`Detect API contract changes` の 4 つで（`.github/rulesets/main.json`）、E2E、CodeQL、mutation test は含まない。
そのため、これらを飛ばしても merge の条件は変わらない。

main への push の mutation test は [ADR-076](ADR-076-run-mutation-tests-per-change-and-tighten-coverage-gates.md) で週 1 回の schedule に改める。
その分は、この ADR の対象にしない。

## Decision

- E2E、CodeQL、PR の mutation test は、Draft の PR と、ブランチ名が `release-please--` か `renovate/kiro-cli-` で始まる PR で動かさない。Kiro CLI の版は `mise.toml` にあるが、この3つの対象を変えない。
  `pull_request` の `types` に `ready_for_review` を足し、Ready for review にした時点で動かす。
  `converted_to_draft` も足し、Draft に戻したときは、動かさない run が実行中の run を取り消す。
  必須の `CI gate` は Draft でも動かす。
- main への push の CodeQL をやめる。PR と週次の schedule で解析する。
- PR の CodeQL は、`docs/**` と `**/*.md` だけを変える PR では動かさない。
  `javascript-typescript` は `backend/` と `frontend/` の外の JavaScript（`tooling/`、`docker/zap/`、`commitlint.config.mjs`）も解析するため、パスの許可の一覧は置かない。

`tooling/ci-gate-check` が、3 つの workflow の全 job に同じ `if` があることと、`ready_for_review` が `types` にあることを検査する。
`if` が揃っていないと、一部の workflow だけが Draft で動き、Ready にした時点で同じ内容がもう一度動く。

## Consequences

### Positive

- Draft の途中の push で、E2E、CodeQL、mutation test が動かない。
- release-please の PR の 3 つの検査（5 日間で約 142 分）と、main への push の CodeQL（同じく約 124 分）がなくなる。5 日間の合計の約 6.5% にあたる。
- Draft の PR で省ける分は、Draft の割合を集計していないので見込めない。翌週の usage で測る。

### Negative

- E2E、CodeQL、mutation test の失敗は、Ready for review にした後に分かる。
  失敗したら Draft に戻して直す。
  Draft の間にこれらを確かめるには、E2E は `gh workflow run e2e.yml --ref <ブランチ>` で動かせる。
  mutation test の手動実行は全体を変異させ、CodeQL には手動実行がない。
- main の Code Scanning の alert の状態は、最大 1 週間（週次の schedule まで）古くなる。
  PR の結果は main の解析と比べて「新しい alert」を決めるので、main の解析が古いと、すでに main にある alert が PR の CodeQL に新規として出ることがある。この挙動は未確認で、merge 後の最初の PR で確かめる。
- `docs/**` と `**/*.md` だけを変える PR は、CodeQL の対象外になる。週次の schedule では解析される。

### Neutral

- 必須チェックを変えないので、ruleset と branch protection は変更しない。
- 削減の効果は、翌週の Billing の usage で測る。

## Alternatives Considered

### dep-scan と Trivy の main への push を日次の schedule に寄せる

- **Description**：main への push をやめ、日次の schedule だけにする。
- **Pros**：push ごとの実行がなくなる。
- **Cons**：5 日間で合わせて約 190 分で、5 日間の合計の約 5% にとどまる。検査が最大 1 日遅れる。

### Draft の PR を含めて全検査を動かし続ける

- **Description**：今のまま、Draft の push ごとに全検査を動かす。
- **Pros**：失敗に早く気づく。
- **Cons**：Draft の途中の結果は読まれず、同じ PR で何度も動く。

### CodeQL の PR の paths に `backend/**` と `frontend/**` などの許可の一覧を置く

- **Description**：解析の対象のディレクトリだけを許可する。
- **Pros**：動く PR が少なくなる。
- **Cons**：`tooling/` や `docker/zap/` の JavaScript が漏れ、新しいディレクトリを足すたびに一覧を直す必要がある。

## References

- [ADR-057: E2E テストに Playwright と Chromium を採用し、テストデータを公開 API で作る](ADR-057-adopt-playwright-for-e2e-tests.md)
- [ADR-076: PIT を必須でない別のワークフローで変更ごとに実行し、coverage の下限を加える](ADR-076-run-mutation-tests-per-change-and-tighten-coverage-gates.md)
- [ADR-083: CodeQL を advanced setup で管理し、build-mode を明示する](ADR-083-manage-codeql-as-advanced-setup-with-explicit-build-mode.md)
- [ADR-087: 必須チェックを集約ジョブ CI gate を中心にまとめる](ADR-087-gate-required-checks-with-single-aggregate-job.md)
- [Draftからマージまで](../pull-request/review-request-and-merge.md)

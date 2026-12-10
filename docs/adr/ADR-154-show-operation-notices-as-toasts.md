---
type: ADR
title: 'ADR-154: 操作の結果の通知を、画面の中の live region から Toast に移す'
description: 利用者の操作（mutation）の成功と失敗の通知を、画面ごとに置いた <output> から、shadcn の base-nova の Toast（Base UI Toast）に移す決定。通知は各 mutate の callback から lib の共通の関数で出し、global の callback では出さない。失敗の通知は自動で閉じず、見出しを backend の title、説明を操作ごとの catalog の文にし、detail は出さない。Toast の manager を直接使えるファイルを Oxlint で共通の関数と Toaster に限る。
tags: [adr, frontend, ui, accessibility, error-handling]
---

# ADR-154: 操作の結果の通知を、画面の中の live region から Toast に移す

## Status

Proposed

## Date

2026-12-10

## Context

利用者の操作（mutation）の結果は、画面ごとに置いた live region（`<output>`）で知らせていた。
所属の管理の画面は `ProblemNotice` で成功と失敗を出し、テナントの選択の画面とサイドバーの選び直しは、素の `<output>` に失敗の 1 行を出していた。
画面ごとに置き場所と見た目が違い、サイドバーの失敗は小さな文字で出ていた。
テナントの選択の 2 か所は、mutation の `isError` を読んで描画しており、「通知は `mutate` の callback に置く」という規約（[ルーティングと状態](../frontend/routing-and-state.md)）から外れていた。

Refine の `notificationProvider` のように、通知の出し方を 1 か所にまとめたい。
Refine は data hook の成功と失敗で自動で通知を出すが、このリポジトリでは次の制約がある。

- 409 と 422 の説明は、操作ごとに次にすることを書く（[更新の競合（409）の画面の扱い](../frontend/update-conflicts.md)）。
- `mutate` の callback は再取得の後に呼ばれ、最新の cache を読める。
  global の callback は再取得の前に呼ばれる。
- backend の `detail` は付かないか、内部の情報を含みうる（[ADR-127](ADR-127-derive-problem-types-from-failure-reasons.md)）。

UI の部品は shadcn の base-nova（Base UI）で揃えている。
base-nova の shadcn は、Sonner ではなく Base UI Toast の上に作った `Toast` を持つ。

## Decision

操作の結果の通知を、shadcn の `Toast` で出す。

- `packages/ui` に `toast.tsx` を足し、`Toaster` をアプリのルートに 1 つ置く。
- 通知は、`apps/web/src/lib/notice.ts` の `noticeCallbacks` で作った callback を各 `mutate` に渡して出す。
  業務の画面が増えるたびに callback を写さないよう、callback の形と 401 の遷移の間に通知しないことを、この関数の 1 か所に置く。
  失敗を自分で扱う操作が出たら、同じファイルの `notifySuccess` と `notifyFailure` を export して使う。
  global の callback では出さない。
- 失敗の通知は、なぜ失敗したかを見出しに、次にすることを説明に持つ。
  見出しは backend の `title`、説明は操作ごとの catalog の文にし、`detail` と `error.message` は出さない。
  5xx とネットワークの失敗は、見出しと説明を一般の文にする。
  通知に `detail` を出さないことは、`title` と業務固有の `detail` をそのまま出すとした [ADR-016](ADR-016-localize-api-and-spa-messages.md) を、通知について狭める。
- 失敗の通知は自動で閉じず（`timeout: 0`）、`priority: "high"` で読み上げる。
  成功の通知は Base UI の既定の時間（5 秒）で閉じる。
  次の操作を送るときも、前の通知を閉じない（Base UI の既定）。
- 置き場所と重ね方の見た目は、shadcn の `ToastViewport` と `Toast` の class に従う（狭い画面は下端の中央、`sm` 以上は右下）。
  同時に見せる数の上限（`limit`）は、Base UI の既定の 3 に従う。
- 画面を読み込めなかったこと（`RouteError`）、入力欄の誤り、状態だけを出す画面は、通知にしない。
- テナントの選択の成功は通知しない。
  成功すると文書を `/` で読み直し、Toast が消えるためである。
- `@frontend/ui/toast` を import してよいファイルを、`lib/notice.ts` と `Toaster` を置くルートに限り、Oxlint の `no-restricted-imports` で検査する。
- 画面の中の `ProblemNotice` は消す。

## Consequences

### Positive

- 通知の置き場所、見た目、閉じ方、読み上げの強さが、画面によらず揃う。
- 失敗を自動で閉じないことと `detail` を出さないことを、共通の関数の 1 か所で守れる。
- テナントの選択の失敗が、規約どおり `mutate` の callback から出る。

### Negative

- 通知が画面の外の層に出るため、どの操作の結果かを、文の中身で伝える必要がある。
- 失敗の通知は利用者が閉じるまで残り、続けて失敗すると積み重なる。
- Base UI は、上限の 3 を超えた古い通知に `data-limited` を付けて inert にし、shadcn の class（`data-limited:opacity-0`）がそれを見えなくする。
  4 つ目の通知が出ると最も古い通知が隠れるので、開いたままの失敗の通知も、新しい通知が閉じるまで隠れうる。
- Base UI は、通知の領域に focus がない間だけ、優先度の高い通知の読み上げの写しを領域の外に置く。
  キーボードの focus が領域から出ると写しを作り直すので、開いたままの失敗の通知がもう一度読み上げられうる。
  これは Base UI のソースを読んで判断したことで、スクリーンリーダーでは確かめていない。
- `toast` の manager は module の singleton なので、テストは通知を `Toaster` を描画して読む。

### Neutral

- 読み込み中の表示（`RoutePending`）の `<output>` は残る。
  live region の規約は、状態の変化を読み上げる表示に限って続く。

## Alternatives Considered

### 選択肢1: Refine のように global の callback で自動で通知する

- **Description**：`MutationCache` の `onSuccess` と `onError` で、すべての mutation の結果を通知する。
- **Pros**：画面が何も書かなくても通知が出る。
- **Cons**：操作ごとの説明を出せない。
  再取得の前に呼ばれる。
  `generated-api/no-mutation-callbacks-in-options` の規約と食い違う。

### 選択肢2: 成功だけを Toast にし、失敗は画面の中の live region に残す

- **Description**：消えてよい成功は Toast、読む必要のある失敗は画面の中に出す。
- **Pros**：失敗が操作の近くに残る。
- **Cons**：出し方が 2 つ残り、画面ごとに置き場所を決める手間が続く。
  失敗の Toast を自動で閉じなければ、読む前に消える問題は起きない。

### 選択肢3: `ProblemNotice` を使う画面を増やす

- **Description**：今の live region を共通の部品として、通知を出す画面すべてに置く。
- **Pros**：依存も部品も増えない。
- **Cons**：画面ごとに置き場所と状態を持ち、サイドバーのような狭い場所では読みにくい。

## References

- [Refine の Notifications](https://refine.dev/core/docs/guides-concepts/notifications/)
- [shadcn の Toast（Base UI）](https://ui.shadcn.com/docs/components/base/toast)
- [Base UI の Toast](https://base-ui.com/react/components/toast)
- [WCAG 2.2 の 2.2.1 Timing Adjustable](https://www.w3.org/TR/WCAG22/#timing-adjustable)
- [ADR-127](ADR-127-derive-problem-types-from-failure-reasons.md)

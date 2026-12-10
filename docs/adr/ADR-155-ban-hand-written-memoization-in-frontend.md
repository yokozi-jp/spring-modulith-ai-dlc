---
type: ADR
title: 'ADR-155: フロントエンドで手書きのメモ化を禁止し、Oxlint で止める'
description: memo、useMemo、useCallback を packages/ui の外で禁止し、ローカルの Oxlint 規則で検出する。参照の同一性が要る箇所は useState の遅延初期化で書く。
tags: [adr, frontend, react, lint]
---

# ADR-155: フロントエンドで手書きのメモ化を禁止し、Oxlint で止める

## Status

Proposed

## Date

2026-12-10

## Context

[ADR-026](ADR-026-enable-react-compiler-with-oxc.md)は、手作業の memoization の判断を不要にするため、React Compiler を有効にした。
それでも[フロントエンドのルーティングと状態管理](../frontend/routing-and-state.md)は、「参照同一性が契約になる場合や計測で効果を確認した場合を除き、先回りして追加しない」と書くだけで、検査はなかった。
この規約は書き手の判断に頼るため、エージェントが Compiler と重ねて `useMemo` や `useCallback` を足しても止まらない。

`useMemo` と `useCallback` は、React の公式 docs が性能のための hint と位置づける。
React は cache を捨てることがあるので、参照の同一性を保証する手段にならない。
同一性を保証できるのは `useState` の遅延初期化である。
`useRef` は、`react/refs` が render 中に `ref.current` を読むのを禁じるので、遅延初期化に使えない。

`apps/web` の手書きのメモ化は、`apps/web/storybook/route-screen.tsx` の 2 か所の `useMemo` だけだった。
どちらも同一性が目的で、`useState` の遅延初期化で書ける。
`react/hook-use-state` が `[値, setter]` の組を求めるので、prop が変わったときの作り直しに setter を使って書く。
`packages/ui` の `sidebar.tsx` は shadcn 由来で、上流の書き方のまま取り込んでいる。

## Decision

`react` の `memo`、`useMemo`、`useCallback` を、`packages/ui` を除くフロントエンドのコードで禁止する。
ローカルの Oxlint 規則 `react-rules/no-memoization`（`frontend/lint/react-rules.js`）が、`react` からの import と再 export、default import の名前の参照、分割代入を検出し、`task fe-check` と CI で失敗にする。
`react-rules/no-effect`（[ADR-088](ADR-088-ban-react-effects-in-frontend.md)）と同じ走査を共有する。

参照の同一性が契約になる箇所は、`useState` の遅延初期化で書く。
計測で効果を確認した場合の例外は設けない。
例外が要るときは、理由を書いた `oxlint-disable-next-line` で外すか、この ADR を見直す。

`packages/ui` は規則から外す。
shadcn の部品を、上流の書き方のまま取り込むためである。

`react/jsx-no-constructed-context-values` は、Provider の `value` を `useMemo` で包むよう指示するので、この判断と矛盾する。
`apps/**` でこの規則を off にする。

## Consequences

### Positive

- 書き手の判断に頼っていた規約を、機械で止められる。
- Compiler と手書きのメモ化が重なる書き方を作り込めなくなる。
- 同一性が要る箇所が、`useMemo` ではなく、保証のある `useState` で書かれる。

### Negative

- 規則は `react` からの import に結び付けて判定する。
  自前の関数で包んだ呼び出しは見逃す。
- 規則は import の指定子を報告するので、理由つきの disable は、そのファイルのすべての使用に効く。
- Compiler が最適化できないコードでも、手書きのメモ化で補えない。
- `react/jsx-no-constructed-context-values` が `apps/**` で効かなくなるので、Compiler が最適化できない Provider の `value` は検出されない。

### Neutral

- 計測で効果を確認した場合の例外は、必要になった時点で、この ADR を見直して決める。

## Alternatives Considered

### 選択肢1: 現行の規約（先回りして足さない）を保つ

- **Description**：docs の規約だけで運用する。
- **Pros**：変更がない。
- **Cons**：検査がなく、エージェントが Compiler と重ねて足しても止まらない。

### 選択肢2: 組み込みの `no-restricted-imports` で禁止する

- **Description**：`useMemo` などを import の制限に加える。
- **Pros**：新しい規則を要さない。
- **Cons**：`React.useMemo` のような default import 経由の参照と分割代入を検出できない。
  `no-restricted-imports` は後の override が置き換えるので、層ごとの設定に足し込む手間も大きい。

### 選択肢3: 例外を許す（計測で効果を確認した場合）

- **Description**：計測の根拠を添えれば、手書きのメモ化を許す。
- **Pros**：Compiler の取りこぼしを手で補える。
- **Cons**：計測の根拠を機械で確かめられず、例外が広がる。

## References

- [フロントエンドのルーティングと状態管理](../frontend/routing-and-state.md)
- [フロントエンドのLint設定](../frontend/lint-config.md)
- [ADR-026: OXCでReact Compilerを有効化する](ADR-026-enable-react-compiler-with-oxc.md)
- [ADR-088: フロントエンドで useEffect を禁止し、Oxlint で止める](ADR-088-ban-react-effects-in-frontend.md)
- [React: useMemo の Caveats](https://react.dev/reference/react/useMemo#caveats)

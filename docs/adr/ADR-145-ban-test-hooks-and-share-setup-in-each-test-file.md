---
type: ADR
title: 'ADR-145: テストに hook を書かず、全テストの前後の処理を each-test.ts に、1 つのテストの準備を prepare の関数に置く'
description: Vitest と Playwright のテストで beforeEach などの hook を lint で禁じ、全テストの前後の処理は each-test.ts の 1 か所に、1 つのテストの準備はテストの最初で呼ぶ prepare で始まる関数に置く判断。
tags: [adr, frontend, e2e, testing, lint, playwright, vitest]
---

# ADR-145: テストに hook を書かず、全テストの前後の処理を each-test.ts に、1 つのテストの準備を prepare の関数に置く

## Status

Proposed

## Date

2026-12-01

## Context

Vitest のテストは、`describe` ごとに `beforeEach` と `afterEach` で準備と後片付けをしていた。
どの準備がどのテストに効くかは、`describe` の入れ子をたどらないと分からなかった。
`afterEach` の多くは、setupFiles がすでに行う後片付け（`vi.unstubAllGlobals`、`vi.useRealTimers` など）の繰り返しだった。
E2E の `logout.spec.ts` は、ファイルの直下の `let` を `beforeEach` で書き換え、`afterEach` で確かめていた。

「setup」という言葉は 2 つの意味で使われていた。
Vitest の `src/testing/setup.ts` は各テストの前後に毎回動き、Playwright の `*.setup.ts` は実行の最初に 1 回だけ動く。

E2E の書き方を `eslint-plugin-playwright` の全規則で固めるにあたり、hook の扱いを Vitest と Playwright で揃え、レビューで読む場所を減らしたい。
このリポジトリはサンプルであり、読みやすさと保守のしやすさを優先する。

## Decision

テストのファイルに hook（`beforeEach`、`afterEach`、`beforeAll`、`afterAll`）を書かない。
準備と後片付けは、役割ごとに次の名前の場所に置く。

| 役割                 | Vitest                                    | Playwright                                                            |
| -------------------- | ----------------------------------------- | --------------------------------------------------------------------- |
| 実行の最初に 1 回    | 使わない                                  | `*.setup.ts`（setup project）                                         |
| 全テストの前後に毎回 | `src/testing/each-test.ts`（setupFiles）  | `e2e/each-test.ts`（`auto: true` の fixture）                         |
| 1 つのテストの準備   | テストの最初で呼ぶ `prepare` で始まる関数 | テストの最初で呼ぶ `prepare` で始まる関数か、`fixtures.ts` の fixture |

- Vitest の `prepare` の関数が後片付けを要するときは、関数の中で `onTestFinished` に登録する。
- E2E の spec は `test` を `fixtures.ts` から受け取る。`fixtures.ts` は `each-test.ts` の `test` を広げる。
- lint で強制する。
  テストのファイルに `vitest/no-hooks` と `vitest/require-hook`、E2E に `playwright/no-hooks` と `playwright/require-hook` を error で当てる。
  `each-test.ts` と `fixtures.ts` を除く E2E のファイルでの `@playwright/test` の `test` の import と再 export は、jsPlugin の `e2e/use-shared-test` が禁じる。
  `src/testing/` の補助での hook も、`each-test.ts` を除いて禁じる。
- `prepare` の名前は lint で強制せず、docs の規約にする。

## Consequences

### Positive

- 全テストの前後に何が起きるかは、Vitest でも Playwright でも `each-test.ts` を 1 つ開けば分かる。
- 1 つのテストの準備は、そのテストの最初の行に見える。`describe` の入れ子をたどらずに読める。
- ファイルの直下で書き換える状態がなくなり、テストの間で状態が漏れない。
- E2E の CSP の違反の検査が、ログアウトの spec だけでなく、全 E2E の全タブに効く。

### Negative

- 同じ準備を持つテストは、それぞれの最初で `prepare` の関数を呼ぶため、呼び出しの行が増える。
- Testing Library や MSW の公式の例は hook で書かれているため、例をそのまま写せない。
- `prepare` の名前は機械で検査しないため、レビューで見る。

### Neutral

- setupFiles のファイル名を `setup.ts` から `each-test.ts` に変えた。過去の ADR の記述は書き換えない。
- Vitest の `test.extend` は使わない。各テストのファイルが自前の `test` を import しなければ準備が黙って動かなくなり、その誤りを防ぐ lint がもう 1 つ要るためである。

## Alternatives Considered

### 選択肢1: hook を許す

- **Description**：今の書き方を続け、`no-hooks` と `require-hook` を off にする。
- **Pros**：書き換えが要らない。公式の例をそのまま写せる。
- **Cons**：どの準備がどのテストに効くかを入れ子から読む負担が残る。ファイルの直下の共有の状態を防げない。

### 選択肢2: Vitest も fixture（`test.extend`）に揃える

- **Description**：Vitest でも準備と後片付けを `test.extend` の fixture にし、setupFiles の hook もなくす。
- **Pros**：Playwright と仕組みまで揃う。
- **Cons**：各テストのファイルが自前の `test` を import しないと、準備も後片付けも失敗せずに動かない。防ぐための import の制限が要り、規則が増える。

### 選択肢3: hook を E2E だけで禁じる

- **Description**：Playwright にだけ `no-hooks` と `require-hook` を当てる。
- **Pros**：変更が E2E に閉じる。
- **Cons**：Vitest と E2E で準備の書き方が違い、レビューで読み分ける必要が残る。

## References

- [ADR-027: Frontendのテスト基盤を標準化する](ADR-027-adopt-frontend-testing-stack.md)
- [ADR-034: Frontend ランタイムを固定し Oxlint 全カテゴリを強制する](ADR-034-pin-frontend-runtime-and-enforce-oxlint-categories.md)
- [ADR-057: E2E テストに Playwright と Chromium を採用し、テストデータを公開 API で作る](ADR-057-adopt-playwright-for-e2e-tests.md)
- [Playwright: Fixtures](https://playwright.dev/docs/test-fixtures)
- [Vitest: onTestFinished](https://vitest.dev/api/#ontestfinished)
- [eslint-plugin-playwright](https://github.com/mskelton/eslint-plugin-playwright)

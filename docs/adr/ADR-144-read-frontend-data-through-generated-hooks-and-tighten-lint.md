---
type: ADR
title: 'ADR-144: フロントエンドの data を生成 Hook だけで読み書きし、書き方の規則を Oxlint で止める'
description: フロントエンドの data の読み書きを Orval の生成 Hook に限り、cache の書き換えを src/api に閉じ、default export、snapshot、data-testid、props と Hook の書き方を Oxlint とテストで止める決定。
tags: [adr, frontend, lint, api, testing]
---

# ADR-144: フロントエンドの data を生成 Hook だけで読み書きし、書き方の規則を Oxlint で止める

## Status

Proposed

## Date

2026-12-01

## Context

画面の data の読み方は二つあった。
docs は、component が `useSuspenseQuery(get<Operation>SuspenseQueryOptions())` を書くように示していた。
Orval が生成する `use<Operation>Suspense()` は、中で同じ options を作って `useSuspenseQuery` を呼ぶので、同じ処理を別の形で書ける。
`useQuery` に手書きの `queryKey` と `queryFn` を渡せば、生成 client を通らずに data を読めた。
どの形も lint を通るため、エージェントが書く形は揃わなかった。

mutation の後の再取得は、`src/api/query-client.ts` の `MutationCache` の `onSettled` が全 query を無効化して行う（[mutationの後のcache](../frontend/routing-and-state.md#mutationの後のcache)）。
feature が `invalidateQueries` や `setQueryData` を呼ぶと、この無効化と重なり、どこで cache が変わるかを追う場所が増える。

[ADR-034](ADR-034-pin-frontend-runtime-and-enforce-oxlint-categories.md) は、Vite の設定が default export を要るため `import/no-default-export` を全体で off にしていた。
default export を要るのは、Vite、Playwright、Orval の設定ファイルと、Oxlint が読む jsPlugin の module だけである。
全体で off にしたため、ほかのファイルも default export を書けた。

[ADR-116](ADR-116-define-frontend-file-roles.md) のファイルの役割のチェックリストには、props の分割代入、boolean の props の名前、Hook の戻り値、テストの query のように、AST で判定できるのに［自分で点検］のままの項目が残っていた。
`data-testid` は、テストの規約が他の query で取れない場合に限っていたが、止める検査がなかった。
snapshot には規約がなかった。

外部の Pull Request（yokozi-jp/spring-modulith-ai-harness#143）がレビューで示した書き方の規則を、このリポジトリの規約と ADR に照らして一つずつ比べた。

## Decision

`apps/*/src` の `src/api`、`src/testing`、テストファイルの外では、data を Orval の生成 Hook だけで読み書きする。

- component と Hook は、生成の `use<Operation>Suspense()` で読み、生成の `use<Operation>()` で mutation を送る。補足の欄は suspense なしの `use<Operation>()` で読む。
- loader は、これまでどおり `preloadQuery(get<Operation>SuspenseQueryOptions())` で cache に入れる。生成 Hook が同じ options から query key を作るので、component は loader が入れた cache を読む。
- `@tanstack/react-query` の `useQuery`、`useMutation`、`useSuspenseQuery`、`useInfiniteQuery`、`useSuspenseInfiniteQuery`、`useQueries`、`useSuspenseQueries` と、`@frontend/api/api-fetch` の import を `no-restricted-imports` で禁じる。
- 生成 Hook と生成の query options に `queryFn` を渡すことと、`src/api` の外で `queryKey` に配列を書くことを、jsPlugin の `react-rules/no-handwritten-query-key` で禁じる。足りない API は OpenAPI に足して生成する。
- 手書きの query 定義（`queries.ts`）は作らない。複数の query の合成は feature の Hook で生成 Hook を組み合わせ、引数を組む関数は feature の module に置く。
- 生成 Hook の `mutation` の options に `onSuccess`、`onError`、`onSettled` を書くことを、`react-rules/no-mutation-callbacks-in-options` で禁じる。画面遷移と通知は `mutate` の callback に置く。

query client の cache を書き換える method（`setQueryData`、`setQueriesData`、`invalidateQueries`、`removeQueries`、`resetQueries`、`refetchQueries`、`cancelQueries` と、`queryClient.clear`）は、`src/api` の外で `no-restricted-properties` により禁じる。
`useQueryClient` は、cache を読むために使ってよい。

`import/no-default-export` を error にし、default export を読む道具のファイル（`**/*.config.ts` と `lint/*.js`）だけで off にする。

テストと component の書き方の次の規則を Oxlint で止める。

- snapshot の matcher を、`not`、`resolves`、`rejects` の付いた形を含めて `vitest/no-restricted-matchers` で禁じる。
- `data-testid` の属性と `*ByTestId` の query を、`react-rules/no-test-id` ですべてのファイルで禁じる。
- 「こと」で終わる `it` と `test` の title を、`vitest/valid-title` の `mustNotMatch` で禁じる。
- component の props を引数で分割代入しない書き方（`react-rules/no-props-parameter`）、同じファイルで宣言した props の型（`react-rules/inline-props-type`）、`is`、`has`、`can`、`should` で始まらない boolean の props（`react-rules/boolean-prop-name`）を禁じる。
- feature の Hook が object literal 以外を返すことを、`features/*/hooks/**` で `react-rules/hook-returns-object` により禁じる。
- アプリの `space-x-*`、`space-y-*`、`z-*`、`animate-pulse` を、`better-tailwindcss/no-restricted-classes` で禁じる。`packages/ui` には効かせない。
- nursery の `no-unreachable-loop` を、カテゴリとは別に個別に有効にする。

`features/<feature>/` と `lib/` の直下の `.ts` は、隣に `.test.ts` を置く。
置かない module は、`frontend/lint/feature-layout.test.js` の例外の一覧に、確かめるテストを理由として書く。
Hook は画面のテストで確かめるため、対象にしない。

ファイルの役割のチェックリストは、規則が判定する項目を［Oxlint で検査：<規則>］か［配置の検査：frontend/lint/feature-layout.test.js］に改める。
規則の範囲と検出しない書き方は [フロントエンドのLint設定](../frontend/lint-config.md) に書く。

外部の Pull Request の規則のうち、次のものは既存の判断と食い違うため採らない。

- `vi.mock` の規則：module mock は [ADR-034](ADR-034-pin-frontend-runtime-and-enforce-oxlint-categories.md) が禁じ、HTTP は MSW で置き換える。
- MSW の禁止：API を使う component test は [ADR-027](ADR-027-adopt-frontend-testing-stack.md) が MSW で書くと決めている。
- `types/` ディレクトリ：型は feature の module に置く（[ADR-032](ADR-032-organize-frontend-by-business-feature.md)）。
- form のライブラリの禁止：form は [ADR-023](ADR-023-adopt-tanstack-form-and-zod.md) の TanStack Form で書く。
- `better-tailwindcss/enforce-shorthand-classes`：`enforce-canonical-classes` と役割が重なるため、[ADR-034](ADR-034-pin-frontend-runtime-and-enforce-oxlint-categories.md) が有効にしないと決めている。

## Consequences

### Positive

- data の読み方が一つになり、component は生成 Hook の名前から operation を追える。
- 手書きの `queryKey` と `queryFn` で生成 client を迂回する書き方を、lint が直し方とともに止める。
- cache を書き換える場所が `src/api` に限られ、mutation の後の再取得を追う場所が一つになる。
- チェックリストの［自分で点検］が減り、レビューで見る項目が機械で判定できないものに絞られる。

### Negative

- jsPlugin の規則は名前と AST の形で判定する。生成の関数を `@frontend/api/endpoints/` からの import の名前で見分けるため、変数に入れた options、生成の関数を包んだ自前の関数、アロー関数の component、`queryClient` 以外の名前の変数の `clear` を見逃す。
- Oxlint の JS plugin API は alpha であり、更新のたびに `frontend/lint/lint-config.test.js` で動作を確かめ直す必要がある。
- mutation ごとに無効化の範囲を絞るときも、feature ではなく `src/api` の `onSettled` に `mutationKey` か `meta` で分岐を書く必要がある。
- Hook は `useState` の組のような配列を返せず、object に包む。
- `data-testid` の禁止は E2E にも効くため、Playwright でも role と label で要素を探す。
- `frontend/vite.config.ts` には `features/*/{form,queries}.ts` の override が残り、`queries.ts` を作らないという決定と食い違う。

### Neutral

- loader の書き方と `preloadQuery` は変わらない。
- default export の例外はファイル名の glob で決めるため、default export を読む道具を足したら glob を見直す。

## Alternatives Considered

### `useSuspenseQuery` に生成の options を渡す形に揃える

- **Description**：component は `useSuspenseQuery(get<Operation>SuspenseQueryOptions())` で読み、生成の suspense の Hook を使わない。
- **Pros**：loader と component が同じ関数の名前を使う。
- **Cons**：読むたびに二つの import が要り、生成 Hook と同じ組み合わせを手で書く。引数が生成の options かを lint で確かめるには、引数の式を追う規則が別に要る。

### 二つの形を両方許す

- **Description**：生成 Hook と `useSuspenseQuery` のどちらで読んでもよいとする。
- **Pros**：既存のコードを直さずに済む。
- **Cons**：同じ処理の書き方が二つ残り、lint で揃えられない。

### feature で個別に cache を無効化してよいとする

- **Description**：`invalidateQueries` を feature の Hook から `get<Operation>QueryKey()` で呼べるようにする。
- **Pros**：mutation ごとに再取得する query を絞りやすい。
- **Cons**：global の `onSettled` の無効化と重なり、cache が変わる場所が feature ごとに増える。

### 外部の Pull Request の規則をすべて採る

- **Description**：外部の Pull Request の規則をそのまま入れる。
- **Pros**：規則の選別が要らない。
- **Cons**：MSW、TanStack Form、module mock の禁止、型の置き場所の既存の判断と食い違う。

## References

- [ADR-023: TanStack Form と Zod を採用する](ADR-023-adopt-tanstack-form-and-zod.md)
- [ADR-024: Frontend API client生成にOrvalを採用する](ADR-024-adopt-orval-for-frontend-api-client.md)
- [ADR-027: Frontendのテスト基盤を標準化する](ADR-027-adopt-frontend-testing-stack.md)
- [ADR-032: Frontendを業務機能単位で構成する](ADR-032-organize-frontend-by-business-feature.md)
- [ADR-034: Frontend ランタイムを固定し Oxlint 全カテゴリを強制する](ADR-034-pin-frontend-runtime-and-enforce-oxlint-categories.md)
- [ADR-088: フロントエンドで useEffect を禁止し、Oxlint で止める](ADR-088-ban-react-effects-in-frontend.md)
- [ADR-116: フロントエンドのファイルを役割ごとに分け、役割ごとの文書とチェックリストを置く](ADR-116-define-frontend-file-roles.md)
- [フロントエンドのLint設定](../frontend/lint-config.md)
- [フロントエンドのルーティングと状態管理](../frontend/routing-and-state.md)
- [yokozi-jp/spring-modulith-ai-harness#143](https://github.com/yokozi-jp/spring-modulith-ai-harness/pull/143)
- `frontend/vite.config.ts`
- `frontend/lint/react-rules.js`
- `frontend/lint/feature-layout.test.js`

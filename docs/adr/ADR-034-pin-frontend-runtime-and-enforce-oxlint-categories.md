---
type: ADR
title: 'ADR-034: Frontend ランタイムを固定し Oxlint 全カテゴリを強制する'
description: ローカルと CI の実行差をなくすため、Frontend ランタイムを固定し Oxlint 全カテゴリを強制し、矛盾する規則の調整と import と global の制限の範囲を定める決定。
tags: [adr, frontend, tooling, lint]
---

# ADR-034: Frontend ランタイムを固定し Oxlint 全カテゴリを強制する

## Status

Proposed

## Date

2026-09-30

## Context

> 書き直し：React Doctor を外したため（[ADR-098](ADR-098-remove-react-doctor-over-license-restriction.md)）、Decision から React Doctor の記述を除いた。
> 書き直し：関数の書き方を関数宣言からアロー関数へ改め、戻り値の型を書かせるため。`func-style` を `"expression"` にし、`typescript/explicit-function-return-type` を有効にした。
> 書き直し：規約文書 `lint-config.md` から理由を除くため（Issue #532）、個別の例外の理由を Decision の 1 つの一覧に集めた。
> 書き直し：default export の禁止、nursery の規則の個別の有効化、data の読み書きと cache の書き換えの制限を決めたため（[ADR-144](ADR-144-read-frontend-data-through-generated-hooks-and-tighten-lint.md)）、Decision の該当する箇所を改めた。

Frontend は Vite+ をツールチェーンの単一入口とし、Node.js は Vite+ が管理する。
これまで Node.js の版はプロジェクトに明示されておらず、Vite+ はローカルで LTS を選び、Frontend CI は `actions/setup-node` にメジャー版 `22` だけを渡していた。
ローカルと CI で解決される Node.js の版が食い違い、片方でだけ再現する不具合を招きうる。
Vite+ とその Vite 互換コアも、`pnpm-workspace.yaml` の catalog でキャレット範囲（`^0.3.3`）を指定していた。
この ADR は Proposed の間に、固定する版を 0.3.3 から 1.6.0 へ書き直した。1.6.0 は Vitest 5.1、Oxlint 1.93、Oxfmt 0.78 を同梱し、`vite.config.ts` を変えずに済む。Oxlint 1.93 の `unicorn/consistent-function-scoping` が報告した 2 件の関数を移すだけで、Frontend の検査が通る（Issue #462）。

Lint は `vp check` へ集約し、型認識 Lint と型検査、React、Tailwind、shadcn、任意 HTML sink の禁止まで有効化していた。
一方で Oxlint のカテゴリは明示しておらず、既定では correctness 系の多くが警告のままで、警告だけでは `vp check` が失敗しなかった。
検出力を上げるため、Oxlint の安定カテゴリをすべてエラーへ引き上げたい。
ただし、全カテゴリを有効にすると、named export 禁止と default export 禁止のように同時に満たせない規則や、automatic JSX runtime で不要になる規則、Vite や TanStack Router や Vitest の標準構文を禁じる規則が含まれる。

最初の業務 feature を作る前の点検で、全カテゴリの組合せには正しい書き方が一つも通らない箇所が残っていた。
event handler から `navigate()` や `invalidateQueries()` を呼ぶ書き方は、`void`、async handler、`.catch` を含めて 7 通りすべてが違反になった。
`undefined` の判定は、`x !== undefined` も `typeof x !== "undefined"` も違反になり、型名と比べる形しか通らなかった。
また、共有層、route、Base UI、`fetch`、テスト用部品の import を制限する規則がなく、`no-restricted-imports` は有効でも禁止の一覧が空だった。
後に、`lib`、`i18n`、`api`、`components` の間の向きと、型だけの循環と、テストファイルの層の制限が検査されていないことが分かった。既存のコードを真似る書き方が増える前に、これらも lint で止める。

## Decision

Node.js の版を `frontend/.node-version`（`24.21.0`）で固定し、これを正本とする。
Vite+ は `.node-version` を最優先で解決し、Frontend CI も `node-version-file: frontend/.node-version` で同じ値を参照する。
Vite+ と Vite 互換コアは catalog で完全固定（`1.6.0`）し、更新は明示的な依存更新の PR で行う。

Oxlint の `correctness`、`suspicious`、`pedantic`、`perf`、`style`、`restriction` をすべてエラーにする。
開発中の `nursery` はカテゴリでは有効化せず、使う規則だけを個別に有効にする（`no-unreachable-loop`、[ADR-144](ADR-144-read-frontend-data-through-generated-hooks-and-tighten-lint.md)）。
組み込みプラグインは eslint core に加えて `unicorn`、`typescript`、`oxc`、`react`、`import`、`vitest`、`jsx-a11y`、`promise` を有効にする。
`denyWarnings` で警告も CI を止め、`reportUnusedDisableDirectives` で不要になった抑制コメントをエラーとして検出する。
`typeAware` と `typeCheck` は維持する。

カテゴリ全体を維持したうえで、次のものに限って個別規則を無効化または調整する。
相互に矛盾する規則（default export の強制など）、automatic JSX runtime で不要な規則、TanStack Router の named export や CSS の副作用 import、React の `className` と props spread、modern な async / optional chaining / rest、Vitest の hook や import に関する標準構文、Oxfmt や型推論と役割が重複するか可読性を下げる規則である。
加えて、次の規則を調整する。

- `import/no-default-export` は有効にし、default export を読む Vite、Playwright、Orval の設定ファイル（`**/*.config.ts`）と jsPlugin の module（`lint/*.js`）だけで無効にする（[ADR-144](ADR-144-read-frontend-data-through-generated-hooks-and-tighten-lint.md)）。
- `no-void` を `allowAsStatement: true` にする。
  event handler から呼ぶ Promise を捨てる書き方が、`void`、async handler、`.catch` を含めてすべて違反になるためである。
  `void` を付けてよいのは、reject しない Promise（`invalidateQueries`、`refetchQueries`、`refetch`）、内部で失敗を処理した Promise、`onSubmit` が例外を投げない場合の `form.handleSubmit()` に限る。
  `typescript/no-misused-promises` と `typescript/strict-void-return` は既定のまま残し、async 関数を JSX の event handler に直接渡さない。
- `no-undefined` を無効にし、`undefined` の比較を `x === undefined` にそろえる。
  有効なままだと型名と比べる形しか通らないためであり、上書きと shadowing は有効なままの `no-global-assign` と `no-shadow-restricted-names` が防ぐ。
- `better-tailwindcss/enforce-canonical-classes` を有効にし、class の表記を正規形にそろえる。
  `enforce-shorthand-classes` は役割が重なるため有効にしない。
- `func-style` は `"expression"` にし、名前を付ける関数をアロー関数にそろえる。
  関数型（`type OrderPolicy = (order: Order) => Decision` など）を実装側に型注釈で強制でき、型の推論が要る場所で `func-style` の抑制を書かずに済むためである。
  `react/function-component-definition` も component をアロー関数にそろえる。
  `.tsx` のジェネリックなアロー関数は `<T,>` と書く。
  `func-style` の `"expression"` は関数式と `export default` の関数宣言を許すので、ローカルの `function-style/arrow-only` が `const` に代入した関数式と `export default` の関数宣言を禁じる。
- `typescript/explicit-function-return-type` を `allowExpressions: true` で有効にし、`const` に代入するアロー関数に戻り値の型を書かせる。
  コードをエージェントが書くため、型を書く負担が小さく、関数の契約が読み取れる利点が勝つ。
  callback と、関数型の注釈を付けた変数は対象外である。
  型引数が多く書き下せない戻り値（TanStack Form の `form` など）だけ、理由付きの行単位の抑制で許す。
- `react/jsx-filename-extension` は、既定が `.jsx` だけを許すため、`.tsx` も許可する。
- `id-length` は、react-i18next の翻訳関数の慣用名である `t` だけを例外にする。
- `no-underscore-dangle` は、`apps/web/vite.config.ts` の `define` が置き換える `__TELEMETRY_ENABLED__` と `__TELEMETRY_APP__` だけを許可する。
  ほかの識別子と衝突しない名前にするためである（[ADR-068](ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。
- `no-duplicate-imports` は、型の import を値の import と分けて書けるように `allowSeparateTypeImports` を有効にする。
- `vitest/no-restricted-vi-methods` は restriction カテゴリで有効だが、option を指定しないと何も禁止しないため、`mock`、`doMock`、`waitFor`、`waitUntil` を指定する。
  module mock はテストを実装の詳細に依存させる。
  `vi.waitFor` と `vi.waitUntil` は既定の上限の 1 秒を一括で変えられず、負荷の高いマシンで失敗する。
- `lint/**` では、型安全の規則（`typescript/no-unsafe-assignment`、`no-unsafe-call`、`no-unsafe-member-access`）と `import/no-nodejs-modules`、`new-cap` を無効にする。
  Node 側の Lint ツールであり、Oxlint の JS plugin API に型がないためである。
  `lint/**` は tsconfig の対象外で、未定義の識別子が報告されないため、Node の global を許した `no-undef` を有効にする。
  型を使う規則（`typescript/no-unsafe-return` など）は JSDoc の型で動くため、JSDoc の型の注釈は消さない。
- `packages/ui/**` では、`shadcn/no-restyle`、`shadcn/no-arbitrary-values`、`shadcn/require-static-classes` を無効にする。
  shadcn の生成物の書き方に合わせ、生成物を手で直さずに registry から更新できる形を保つためである。
- `packages/ui/**` と `apps/*/src/routes/**` では、`react/only-export-components` を無効にする。
  shadcn の生成物は `buttonVariants` のような variant を component と同じファイルから export し、TanStack Router の route file は `Route` を export するためである。
- テストファイルでは、`react/jsx-no-literals` と `import/max-dependencies` を無効にする。
  テストの固定文言は catalog に通さずに書け、import の数は検証対象に合わせて増えてテスト自身の責務の大きさを表さないためである。

`radix`、`no-new-wrappers`、`typescript/consistent-type-definitions`、`import/no-relative-parent-imports` はカテゴリ指定ですでに有効なので、個別に列挙しない。

import と global の静的な制限は、組み込みの `no-restricted-imports`、`no-restricted-globals`、`no-restricted-properties` の override で書く。
共有層（`src/{api,components,lib,i18n}/**`）から feature と route を、feature（`src/features/**`）から route を、`src/components/ui/**` 以外から `@base-ui/**` を禁じる。
`src/api/**` 以外では global の `fetch` と `XMLHttpRequest`、`window.fetch`、`globalThis.fetch` を禁じる。
テストファイルと `src/testing/**` 以外では `msw`、`msw/**`、`@/api/generated/mocks/**`、`@/testing/**`、`@testing-library/**` を禁じる。
`src/api/**`、`src/testing/**`、テストファイル以外では TanStack Query の取得と mutation の Hook と `apiFetch` の import を、`src/api/**` 以外では query client の cache を書き換える method を禁じる（[ADR-144](ADR-144-read-frontend-data-through-generated-hooks-and-tighten-lint.md)）。
override の option はマージされず後の override で置き換わるため、既存の `DOMParser` と HTML 系 property の禁止を含めて禁止の一覧を `vite.config.ts` の定数に分け、override ごとに組み合わせる。
組み合わせた結果は、違反例の fixture（`lint/fixtures/**`、通常の Lint から除外）を実際の設定で Lint するテストで確かめる。
feature 間の import は、動的な規則が要るため jsPlugin の `feature-boundaries/no-cross-feature-import` で禁じる（[ADR-032](ADR-032-organize-frontend-by-business-feature.md)）。

ファイル単位で Lint を無効化したり、カテゴリ全体を警告へ戻したりしない。
範囲を限定する調整は、Node 側 Lint ツール（`lint/**`）、共有層（`src/{api,components,lib,i18n}/**`）、feature（`src/features/**`）、shadcn 由来コンポーネント（`src/components/ui/**`）、API client（`src/api/**`）、ルートモジュール（`src/routes/**`）、テストファイルと `src/testing/**` の override で行う。
例外と調整の一覧、ファイルの範囲ごとに効く制限、Lint を通る書き方は `docs/frontend/lint-config.md` に規則だけを書き、理由はこの ADR に書く。

## Consequences

### Positive

- ローカルと CI が同じ Node.js 版を使い、版差に由来する不具合を減らせる。
- Vite+ とコアの版が固定され、ツールチェーンの更新を明示的な変更として扱える。
- Oxlint の安定カテゴリ全体が品質ゲートになり、警告と不要な抑制コメントも CI を止める。
- 例外を相互矛盾と framework 必須構文に限定し、意味のある規則は有効なまま残せる。

### Negative

- 新しい依存や書き方が、これまで警告だった規則でエラーになり、修正が必要になる場合がある。
- Oxlint の更新で規則やカテゴリの内容が変わると、例外リストの見直しが必要になる。
- Node.js の版更新は `.node-version` を書き換えるだけでよい。CI の workflow は `node-version-file` で、Vite+ は `.node-version` で、同じ値を読む。
- import と global の制限は override の並び順と option の置き換えに依存し、override を並べ替えるときは fixture のテストで組合せを確かめる必要がある。
- アロー関数にそろえると、`const` への代入が定義の前の呼び出しを許さず、補助の関数を使う側より前に書く必要がある。
- 型引数が多く書き下せない戻り値（TanStack Form、zod、TanStack Router）には、理由付きの行単位の抑制が残る。
- アロー関数への統一に、Oxlint の組み込み規則だけでは足りず、ローカルの規則（`function-style/arrow-only`）を保つ必要がある。
- テストファイルの override は option を置き換えるため、領域ごとの層の制限を、後ろの override で組み直して戻している。領域を足すときは、この組み直しにも足す。

### Neutral

- eslint core は Vite+ が常に有効化するため、`plugins` の正規化表示には現れない。
- 型なしの ESLint 互換 JS プラグイン API はアルファであり、`lint/**` の型安全規則は当該ディレクトリに限って無効化している。
- Lint 設定と例外の一覧は `docs/frontend/lint-config.md` に記述し、実装と一致させる。

## Alternatives Considered

### Alternative 1: `devEngines.runtime` で Node.js を固定する

- Description：`package.json` の `devEngines.runtime` に Node.js 版を書く。
- Pros：`package.json` に集約できる。
- Cons：pnpm と Vite+ の双方が Node.js を管理しようとし、ランタイム依存を二重に解決する。
  `.node-version` は Vite+ が最優先で読み、単一の正本になる。

### Alternative 2: カテゴリを段階的にエラー化する

- Description：correctness だけをエラーにし、他は警告のまま残す。
- Pros：初期の修正量が少ない。
- Cons：警告では `vp check` が失敗せず、品質ゲートにならない。
  コードベースが小さい今のうちに全カテゴリを強制する方が移行コストが小さい。

### Alternative 3: 規則を個別に列挙して有効化する

- Description：カテゴリを使わず、必要な規則だけを一つずつ有効にする。
- Pros：有効な規則を完全に制御できる。
- Cons：Oxlint の規則追加に追従できず、一覧の保守が重い。
  カテゴリでまとめて有効にし、例外だけを列挙する方が保守しやすい。

## References

- [ADR-031: Frontend の型検査を厳格化し、tsconfig を正本にする](ADR-031-tighten-frontend-typescript-checks.md)
- [Oxlint: Built-in plugins](https://oxc.rs/docs/guide/usage/linter/plugins.html)
- [Oxlint: CLI reference（カテゴリ）](https://oxc.rs/docs/guide/usage/linter/cli.html)
- [Oxlint: Config file reference（`options`）](https://oxc.rs/docs/guide/usage/linter/config-file-reference.html)
- [Vite+: Environment（Node.js 選択）](https://viteplus.dev/guide/env)
- [Oxlint: Configuring（overrides）](https://oxc.rs/docs/guide/usage/linter/config.html)
- [ADR-032: Frontendを業務機能単位で構成する](ADR-032-organize-frontend-by-business-feature.md)
- [ADR-144: フロントエンドの data を生成 Hook だけで読み書きし、書き方の規則を Oxlint で止める](ADR-144-read-frontend-data-through-generated-hooks-and-tighten-lint.md)
- `frontend/lint/lint-config.test.js`
- `frontend/vite.config.ts`
- `frontend/.node-version`
- `.github/workflows/frontend-ci.yml`
- `docs/frontend/lint-config.md`

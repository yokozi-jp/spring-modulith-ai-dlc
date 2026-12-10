---
type: Convention
title: フロントエンドのLint設定
description: Oxlintの規則の例外と調整、ファイルの範囲ごとの制限、Lintを通る書き方を定め、フロントエンドのコードを書くとき、Lintの規則を緩めるか判断するときに読む。
tags: [convention, frontend, lint]
---

# フロントエンドのLint設定

Oxlintの設定の正本は[`frontend/vite.config.ts`](../../frontend/vite.config.ts)の`lint`である。
カテゴリをすべてエラーにし、次の規則だけを無効化または調整する（[ADR-034](../adr/ADR-034-pin-frontend-runtime-and-enforce-oxlint-categories.md)、[ADR-144](../adr/ADR-144-read-frontend-data-through-generated-hooks-and-tighten-lint.md)）。
ファイルの範囲ごとの制限はoverrideで効かせ、規則のoptionを変えるときは許す範囲のすぐ外側を拒否するfixtureも置く。

`radix`、`no-new-wrappers`、`typescript/consistent-type-definitions`、`import/no-relative-parent-imports`はカテゴリ指定で有効なので、個別に列挙しない。
nurseryの規則はカテゴリ指定で有効にならないので、使う規則（1回しか回らないloopを報告する`no-unreachable-loop`）だけを個別にerrorにする。

OxlintとOxfmtの設定は、workspaceのルートの`frontend/vite.config.ts`の`lint`と`fmt`だけに置き、`apps/web/vite.config.ts`には置かない（[ADR-092](../adr/ADR-092-split-frontend-into-vite-plus-workspace.md)）。
packageの側に`lint`がないため、`vp lint`はルートと`apps/web`のどちらで実行してもルートの設定を使う。
packageの`vite.config.ts`に`lint`か`fmt`があると、`vp lint`をpackageで単体実行したときにルートの規則が黙って外れる。
そのため`frontend/lint/workspace-layout.test.js`が、`apps/*`と`packages/*`のすべての`vite.config.ts`に`lint`と`fmt`がないことを確かめる。
`better-tailwindcss/*`が読むCSSは、packageごとのoverrideが、設定ファイルの場所から作った絶対パスで渡す。
`apps/web/**`は`apps/web/src/style.css`を、`packages/ui/**`は`packages/ui/src/style.css`を指すので、実行する場所によらず同じく解決する。
`apps/web/src/style.css`は`@frontend/ui/style.css`を読み込むため、アプリのCSSからもテーマの変数を解決できる。

## 例外と調整

理由は[ADR-034](../adr/ADR-034-pin-frontend-runtime-and-enforce-oxlint-categories.md)と[ADR-144](../adr/ADR-144-read-frontend-data-through-generated-hooks-and-tighten-lint.md)にある。

- **automatic JSX runtimeとReactの書き方**：`react/react-in-jsx-scope`、`react/forbid-component-props`、`react/jsx-max-depth`、`react/jsx-props-no-spreading`をoffにする。
- **JSXのファイル**：`react/jsx-filename-extension`で`.jsx`と`.tsx`を許可する。
- **exportの形**：`import/no-named-export`、`import/prefer-default-export`、`import/exports-last`、`import/group-exports`をoffにする。
  `import/no-default-export`はerrorにし、default exportを読む道具のファイル（`**/*.config.ts`と`lint/*.js`）と、Storybookのファイル（`**/*.stories.tsx`と`apps/*/storybook/{main,preview}.{ts,tsx}`）だけでoffにする。
- **CSSの読込**：`import/no-unassigned-import`で`**/*.css`を許可する。
- **modernな構文**：`oxc/no-async-await`、`oxc/no-optional-chaining`、`oxc/no-rest-spread-properties`をoffにする。
- **型の明示**：`typescript/explicit-module-boundary-types`、`typescript/prefer-readonly-parameter-types`、`typescript/promise-function-async`をoffにする。
- **`void`**：`no-void`を`allowAsStatement: true`にする（後述）。
- **`undefined`**：`no-undefined`をoffにし、`x === undefined`で比較する。
- **型の参照**：`typescript/triple-slash-reference`を`types: "never"`にし、`/// <reference types>`を禁止する。`@types/node`はフロントエンドの直接の依存になく、Nodeの型は`tsconfig.base.json`の`vite-plus/client`から入る。手元ではルートの`node_modules/@types`に届いて通り、CIでは`TS2688`で落ちる。
- **一律のstyle規則**：`capitalized-comments`、`max-lines-per-function`、`no-magic-numbers`、`no-ternary`、`one-var`、`sort-imports`、`sort-keys`をoffにする。
- **関数の書き方**：`func-style`を`"expression"`にし、`react/function-component-definition`をアロー関数にし、`typescript/explicit-function-return-type`を`allowExpressions: true`で有効にする（後述）。
- **短い識別子**：`id-length`で`t`だけを例外にする。
- **ビルド時の定数**：`no-underscore-dangle`で`__TELEMETRY_ENABLED__`と`__TELEMETRY_APP__`だけを許可する。
- **循環依存**：`import/no-cycle`を`ignoreTypes: false`にし、型だけのimportも循環に数える。
- **型のimport**：`no-duplicate-imports`を`allowSeparateTypeImports: true`にする。
- **Vitestの書き方**：`vitest/no-conditional-in-test`、`vitest/no-hooks`、`vitest/no-importing-vitest-globals`、`vitest/prefer-called-times`、`vitest/prefer-describe-function-title`、`vitest/prefer-expect-assertions`、`vitest/prefer-lowercase-title`、`vitest/prefer-strict-boolean-matchers`、`vitest/prefer-to-be-truthy`、`vitest/require-hook`、`vitest/require-test-timeout`をoffにする。
- **module mock**：`vitest/no-restricted-vi-methods`に`mock`と`doMock`を指定し、`vi.mock`と`vi.doMock`を禁止する。
  HTTPはMSW、globalは`vi.spyOn`か`vi.stubGlobal`で置き換える（[フロントエンドのテストと検証](testing.md#書き方)）。
- **上限が固定の待ち**：`vitest/no-restricted-vi-methods`に`waitFor`と`waitUntil`も指定し、`vi.waitFor`と`vi.waitUntil`を禁止する。
  代わりに、`findBy`か`waitFor`（Testing Library）、`expect.poll`、`createGate`のいずれかを使う（[フロントエンドのテストと検証](testing.md#書き方)）。
- **snapshot**：`vitest/no-restricted-matchers`に、`toMatchSnapshot`、`toMatchInlineSnapshot`、`toThrowErrorMatchingSnapshot`、`toThrowErrorMatchingInlineSnapshot`、`toMatchFileSnapshot`と、それぞれに`not.`、`resolves.`、`rejects.`、`resolves.not.`、`rejects.not.`を付けた形を、`expect.soft`の形も含めて指定して禁止する（[フロントエンドのテストと検証](testing.md#書き方)）。
- **テストのtitle**：`vitest/valid-title`の`mustMatch`で、`it`と`test`のtitleに日本語を求め、`describe`には日本語か空白のない1語を求める。
  `mustNotMatch`で、「こと」で終わる`it`と`test`のtitleを禁止する（[フロントエンドのテストと検証](testing.md#書き方)）。
- **Tailwindのclass**：`better-tailwindcss/enforce-canonical-classes`を有効にし、classを正規形にそろえる（`--fix`で直せる）。
  `better-tailwindcss/enforce-shorthand-classes`は有効にしない。
  `better-tailwindcss/no-restricted-classes`は、`apps/web/**`だけで、`space-x-*`、`space-y-*`、`z-*`、`animate-pulse`、サイドバーの開閉の状態のvariant（`group-data-[state=collapsed]:`など）を、variant（`md:`）と負の値（`-z-10`）を付けた形も含めて禁止する（[フロントエンドのUIとスタイル](ui-and-style.md#uiの書き方)）。
  jsPluginの`tailwind-classes/no-dynamic-class-name`は、`className`の中で値からclass名を組み立てるテンプレートリテラル（`` `pl-${depth}` ``、`` `${tone}${depth}` ``）を禁じる（[フロントエンドのUIとスタイル](ui-and-style.md#uiの書き方)）。
  objectや配列からclassを選ぶkey（`` tones[`${tone}-strong`] ``）は対象にしない。
  関数の引数に渡すkey（`` tones.get(`${tone}-strong`) ``）は報告するため、classはobjectか配列に並べて選ぶ。
  `className`の外で組み立てた文字列と、`cn()`に渡す変数は検出しない。
- **lintを止めるコメント**：jsPluginの`disable-reason/require-disable-reason`は、`oxlint-disable`、`oxlint-disable-next-line`、`oxlint-disable-line`、`eslint-disable`、`eslint-disable-next-line`、`eslint-disable-line`のコメントに、同じ行の`-- <理由>`を求める。
  理由を前の行や、ブロックコメントの次の行に書いても、規則は報告する。
  生成物（`routeTree.gen.ts`と`packages/api/src/generated/**`）は、Lintの対象外なので検査しない。
  `reportUnusedDisableDirectives`は、使われていないコメントを止める別の検査である。
  1つの規則をコメントで止める数は、frontend全体で`frontend/lint/disable-reason.js`の`inlineDisableLimit`までにする。
  上限は、いまfrontend全体で最も多い規則の数である。
  `frontend/lint/disable-reason.test.js`が、Lintの対象のファイル（`ignorePatterns`を除く）のコメントを規則ごとに数え、上限を超えた規則を名前と数とともに報告する。
  ファイル全体やブロックを止めるコメントも、1個と数える。
  Oxlintはプラグインの名前を見ずに規則を止める（`eslint/no-bitwise`と`no-bitwise`は同じ）ので、プラグインの名前を除いて数える。
  同じ種類のファイルが同じ理由で同じ規則を止めているときは、範囲を絞ったoverrideへ移し、production sourceでは規則が効くことをfixtureで確かめる。
  移せないときは、上限を上げる。
- **`lint/**`**：`import/no-nodejs-modules`、`new-cap`、`typescript/no-unsafe-assignment`、`typescript/no-unsafe-call`、`typescript/no-unsafe-member-access`をoffにし、Nodeのglobalを許した`no-undef`を有効にする。
  `lint/**`のJSDocの型の注釈は消さない。
- **`packages/ui/**`**：`shadcn/no-restyle`、`shadcn/no-arbitrary-values`、`shadcn/require-static-classes`、`react/only-export-components`、`react/no-multi-comp`、`react-rules/no-memoization`をoffにする。
  `react/no-multi-comp`は、`Table`と`TableRow`のように、1つのfileに組みの部品を並べるためである。
  `react-rules/no-memoization`は、shadcnの部品を上流の書き方のまま取り込むためである。
  Base UIをimportできるのはこのpackageだけで、`apps/**`では禁止する。
- **shadcnの部品の認識**：`@shadcn/lint`は、アプリの`components.json`の`aliases.ui`（`@frontend/ui`）と、ルートの`settings.shadcn.componentImports`（`^@frontend/ui(/|$)`）の両方で、`@frontend/ui`からimportした部品を認識する。
  認識した部品の`className`に、部品が持つ見た目のclass（`p-4`など）を渡すと`shadcn/no-restyle`が報告し、`mt-2`のような配置のclassは許す。
- **`jsx-a11y`を部品へ効かせる**：`settings["jsx-a11y"].components`で`Link`を`a`、`Button`を`button`、`Input`を`input`のように、`packages/ui`の部品を包む素の要素へ対応づけ、中身が空の`Link`と`Button`を`anchor-has-content`と`control-has-associated-label`が報告するようにする。
  `jsx-a11y/anchor-is-valid`は`specialLink: ["to"]`にして、`<Link to>`を有効なリンクとして扱う（この規則だけで、ほかの規則は`href`を見る）。`<a href="#">`は引き続き報告する。
  `<Link to onClick>`は`no-static-element-interactions`などが報告する。
  `packages/ui`の部品が`components`に載っているかは、`frontend/lint/workspace-layout.test.js`が確かめる。
  名前を変えたimport（`Link as RouterLink`）は`components`に載らず、検査されない。
- **`apps/*/src/routes/**`**：`react/only-export-components`をoffにする。
- **`apps/*/src/features/*/schemas.ts`**：`typescript/explicit-function-return-type`をoffにする。
  zodのschemaの型は入れ子が深く書き下せず、推論なら生成した契約の変更に追随するためである。
  同じfeatureの`hooks/`では、規則は有効のままである。
- **テストファイル**：`react/jsx-no-literals`、`import/max-dependencies`、`import/no-nodejs-modules`、`unicorn/no-null`をoffにする。
  テストはNodeで動いて配信物に入らず、偽物が`null`を返すAPI（`Storage.getItem`、204の`Response`の本文、ZAPのJavaのAPI）をまねるためである。
  `src/testing/**`の補助はStorybookがブラウザで読む（`apps/web/storybook/route-screen.tsx`など）ので、`import/no-nodejs-modules`と`unicorn/no-null`を外さない。
- **道具の設定**（`src`の外の`**/*.config.ts`）：`import/no-nodejs-modules`をoffにする。
  `src`の下の`*.config.ts`は配信物に入るので外さない。
- **story（`**/*.stories.tsx`）**：`react/jsx-no-literals`をoffにし、`eslint-plugin-storybook`の廃止されていない規則を全部errorにする（[Storybook](storybook.md)）。

生成物の`apps/*/src/routeTree.gen.ts`と`packages/api/src/generated/**`は、Lint、整形、coverageから外す。
MSWが生成する`apps/*/storybook/public/mockServiceWorker.js`は、LintとKnipと整形から外す。
`packages/api/src/generated/**`はjscpdとKnipの対象からも外す。
違反を含むfixtureの`lint/fixtures/**`は、Lint、整形、Knipから外し、ルートのテストの`--exclude`でテストの収集からも外す。

## ファイルの範囲ごとの制限

`no-restricted-imports`、`no-restricted-globals`、`no-restricted-properties`は、overrideごとにoptionが置き換わり、マージされない。
そのため禁止の一覧をルートの`vite.config.ts`の定数に分け、overrideごとに組み合わせている。
同じファイルに複数のoverrideが一致すると、後のoverrideのoptionだけが効くので、overrideの並び順を変えるときは組み合わせ結果を確かめる。

| 対象のファイル                     | `no-restricted-imports`                                                                                                     | `no-restricted-globals`と`no-restricted-properties` |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| すべて（top-level）                | 共通の禁止                                                                                                                  | HTML sink、network                                  |
| `apps/web/src/**`                  | データの読み書き、共通の禁止                                                                                                | HTML sink、network、cacheの書き換え                 |
| `apps/web/src/api/**`              | api、共通の禁止                                                                                                             | HTML sink、network                                  |
| `apps/web/src/routes/__root.tsx`   | データの読み書き、Toastのmanagerを除く共通の禁止                                                                            | `apps/web/src/**`を引き継ぐ                         |
| `apps/web/src/i18n/**`             | i18n、データの読み書き、共通の禁止                                                                                          | `apps/web/src/**`を引き継ぐ                         |
| `apps/web/src/components/**`       | component、入口以外の`@frontend/api`、取得とmutationのHook、共通の禁止                                                      | `apps/web/src/**`を引き継ぐ                         |
| `apps/web/src/lib/**`              | lib、入口以外の`@frontend/api`、取得とmutationのHook、共通の禁止                                                            | `apps/web/src/**`を引き継ぐ                         |
| `apps/web/src/lib/telemetry.ts`    | lib、入口以外の`@frontend/api`、取得とmutationのHook、テレメトリSDKを除く共通の禁止                                         | `apps/web/src/**`を引き継ぐ                         |
| `apps/web/src/lib/notice.ts`       | lib、入口以外の`@frontend/api`、取得とmutationのHook、Toastのmanagerを除く共通の禁止                                        | `apps/web/src/**`を引き継ぐ                         |
| `apps/web/src/features/**`         | feature、データの読み書き、共通の禁止                                                                                       | `apps/web/src/**`を引き継ぐ                         |
| `apps/web/src/features/*/hooks/**` | feature、データの読み書き、画面とcomponent、共通の禁止                                                                      | `apps/web/src/**`を引き継ぐ                         |
| `apps/web/src/features/*/*.ts`     | feature、データの読み書き、React、React package、画面、component、hook、共通の禁止                                          | `apps/web/src/**`を引き継ぐ                         |
| `apps/web/src/features/*/form.ts`  | feature、データの読み書き、React、画面、component、hook、共通の禁止                                                         | `apps/web/src/**`を引き継ぐ                         |
| `packages/ui/**`                   | テスト用部品、テレメトリSDK                                                                                                 | top-levelを引き継ぐ                                 |
| `packages/api/**`                  | 共通の禁止                                                                                                                  | HTML sinkだけ                                       |
| `packages/delivery/src/**`         | 共通の禁止、`vite`と`vitest`（テストファイルを除く）                                                                        | HTML sink、network、`process`、`Buffer`             |
| テストファイルと`src/testing/**`   | テスト用部品を除く共通の禁止                                                                                                | 置き場所の行を引き継ぐ                              |
| 各領域のテストファイル             | 上の各領域の行のうち層（component、api、i18n、lib、feature）と入口以外の`@frontend/api`の制限、テスト用部品を除く共通の禁止 | 置き場所の行を引き継ぐ                              |

`apps/web/src/**`の`no-restricted-imports`は、後の層ごとのoverrideが置き換えるので、そのまま効くのは`routes/**`（`routes/__root.tsx`を除く）と`src`の直下のファイル（`main.tsx`、`router-defaults.ts`）である。
`no-restricted-properties`のcacheの書き換えは、`src/api/**`の行だけが外す。
`apps/*/storybook/**`は、テストファイルと`src/testing/**`の行と同じ制限にする。
Storybookの画面のstoryがMSWとテスト用のmockを使うためである。

各禁止の中身は次のとおりである。

- **共通の禁止**：Base UI、テスト用部品、テレメトリSDK、Toastのmanager（`vite.config.ts`の`productionBaseline`）。
- **共有層**：`@/features/**`、`@/routes/**`、`@/routeTree.gen`。
- **入口以外の`@frontend/api`**：`@frontend/api/**`のうち、`api-error`、`csrf`、`unauthorized-redirect`以外。
  `components`と`lib`が使える入口は、この3つだけである。
- **component、api、i18n、lib**：共有層の禁止に加えて、同じ段と上の段の層を`@/<層>`と`@/<層>/**`の両方で禁止する。
  段の定義は[フロントエンドアーキテクチャ](architecture.md#依存方向)にあり、`vite.config.ts`の`appLayerTiers`が持つ。
- **取得とmutationのHook**：`@tanstack/react-query`の`useQuery`、`useMutation`、`useSuspenseQuery`、`useInfiniteQuery`、`useSuspenseInfiniteQuery`、`useQueries`、`useSuspenseQueries`。
  `components`と`lib`では、入口以外の`@frontend/api`が`@frontend/api/api-fetch`を含むので、この禁止だけを足す。
- **データの読み書き**：取得とmutationのHookと`@frontend/api/api-fetch`。
  dataは生成の`use<Operation>Suspense()`と`use<Operation>()`で読み書きする（[フロントエンドのルーティングと状態管理](routing-and-state.md#ルーティング)、[ADR-144](../adr/ADR-144-read-frontend-data-through-generated-hooks-and-tighten-lint.md)）。
  `useQueryClient`と`queryOptions`は禁止しない。
- **feature**：`@/routes/**`、`@/routeTree.gen`。
  routeの情報は`getRouteApi`で取る。
- **画面とcomponent（hook用）**：`@/features/*/pages/**`、`@/features/*/components/**`、`./pages/**`、`./components/**`、`@/components/**`。
  Hookは画面とcomponentに依存しない。
  `../`のimportは`import/no-relative-parent-imports`が禁じる。
- **React（module用）**：`react`、`react/**`、`react-dom`、`react-dom/**`、`react-i18next`。
  featureの直下の`.ts`はReactを使わない関数だけを置く。
- **React package（module用）**：`@tanstack/react-*`、`@frontend/ui/**`、`lucide-react`。
  Reactに依存するpackageを名前で列挙しているので、新しいpackageを足したら`vite.config.ts`の`reactLibraryImports`にも足す。
- **画面、component、hook（module用）**：`@/features/*/{pages,components,hooks}/**`と、`./pages/**`、`./components/**`、`./hooks/**`。
- **`form.ts`**：Reactと画面、component、hookは禁止し、`@tanstack/react-form`と、取得とmutationのHookを除く`@tanstack/react-query`は許可する。
  別の役割であり、moduleではない（[feature の module](file-roles/feature-module.md)）。
- **Base UI**：`@base-ui/**`。
  `@frontend/ui`からimportする。`packages/ui/**`のproduction sourceだけが許す。
- **テスト用部品**：`msw`、`msw/**`、`@frontend/api/mocks/**`、`@/testing/**`、`@testing-library/**`。
- **テレメトリSDK**：`@grafana/*`。
  `src/lib/telemetry.ts`を通して呼ぶ（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。
  静的importと`import()`の両方を検出する。
- **Toastのmanager**：`@frontend/ui/toast`。
  通知は`src/lib/notice.ts`の`noticeCallbacks`で出す（[ADR-154](../adr/ADR-154-show-operation-notices-as-toasts.md)）。
  許すのは、`src/lib/notice.ts`と、`Toaster`を置く`src/routes/__root.tsx`だけである。
- **HTML sink**：globalの`DOMParser`、`innerHTML`などのHTML系property、`document.write`、`document.writeln`。
- **ReactのHTML描画**：`dangerouslySetInnerHTML`（`react/no-danger`）と、iframeの`srcdoc`（`local-security/no-jsx-srcdoc`）。
- **DataTransferのHTML**：`getData`に`text/html`を渡す呼び出し（`local-security/no-data-transfer-html`）と、`DataTransferItem`の`getAsString`の呼び出し（`no-restricted-properties`）。
  `getData`は、関数の名前と、文字列のliteralか埋め込み式のないtemplateで渡した`text/html`だけで見分け、formatの大文字と小文字は区別しない。
  `as`、`satisfies`、`!`、optional chainで包んだ`getData`も報告する。
  変数に入れたformat、`"text/" + "html"`、`String.raw`、`call`と`bind`と`Reflect.apply`を通した呼び出し、分割代入で取り出した`getData`は検出しない。
  非同期のClipboard APIの`ClipboardItem.getType("text/html")`も検出しない。
  `getAsString`はformatを引数に取らないので、itemの種類によらず報告する。
  どちらも名前で見分けるので、`DataTransfer`以外のobjectの`getData`と`getAsString`も報告する。
- **network**：globalの`fetch`と`XMLHttpRequest`、`window.fetch`、`globalThis.fetch`。
  `@frontend/api`の生成clientを使う。`packages/api/**`だけが許可される。
- **cacheの書き換え**：query clientの`setQueryData`、`setQueriesData`、`invalidateQueries`、`removeQueries`、`resetQueries`、`refetchQueries`、`cancelQueries`と、`queryClient.clear`。
  `clear`は`queryClient`という名前の変数のものだけを見て、別の名前の変数と`context.queryClient.clear()`は検出しない。
  mutationの後の再取得は`src/api/query-client.ts`の`MutationCache`の`onSettled`が行う（[mutationの後のcache](routing-and-state.md#mutationの後のcache)）。

テストファイルでは、テスト用部品の制限と、データの読み書きの禁止が外れる。
`apps/web/src/{api,i18n,components,lib,features}`のテストは、領域ごとの層の制限を受ける。
`components`と`lib`のテストは、入口以外の`@frontend/api`の制限も受ける。
`features`のテストは、featureがrouteを参照する制限だけを受ける。
cacheの書き換えの禁止は外れない。
`packages/ui`のテストファイルもこのoverrideに当たるため、Base UIのimportは禁止のままである。

`apps/web/e2e/**`では、Playwright TestのAPIにvitest pluginの規則が当たるため、`vitest/consistent-test-filename`と`vitest/prefer-importing-vitest-globals`を外す。
同じ範囲に`eslint-plugin-playwright`の全規則をerrorで当てる（[Lintとテストのリファレンス](../tooling/lint-and-test.md#フロントエンド)）。
`apps/*/e2e/page-objects/*-page.ts`（ページオブジェクト）は、`@playwright/test`の`expect`と、`support/states`以外の`../support/*`のimportを禁じる。
`apps/*/e2e/specs/*.spec.ts`では、jsPluginの`e2e/no-page-object-import`が、`*-page.ts`の値としてのimportを禁じる。
`apps/*/e2e/**`では、`support/each-test.ts`と`support/fixtures.ts`を除き、jsPluginの`e2e/use-shared-test`が`@playwright/test`の`test`のimportと再exportを禁じる。
`apps/*/e2e/**`では`import/no-relative-parent-imports`を外す。層をまたぐimportは`../`になり、向きと配置は`frontend/lint/e2e-layout.test.js`が検査する。
これらの理由は[E2Eテストの方針と書き方](../e2e/testing-strategy.md)にある。

`vitest/no-hooks`と`vitest/require-hook`は、テストのファイルと`src/testing/`の補助でerrorにし、`each-test.ts`だけ外す。
`apps/*/e2e/**`ではPlaywrightの`test.use`を知らないためこの2つを外し、`playwright/no-hooks`と`playwright/require-hook`が代わりに当たる（[フロントエンドのテスト](testing.md#準備と後片付け)）。
`each-test.ts`は全テストに効かせるhookを`describe`の外に置くので、`vitest/require-top-level-describe`も外す。

次のjsPluginの規則のうち、範囲を書いていないものはすべてのファイルに効く。
関数の名前は、関数宣言と名前付きの関数式では自身の名前、変数に代入したアロー関数と関数式では変数の名前とする（`as`と`satisfies`は外して見る）。
名前が大文字で始まる関数をcomponentとみなす。
`memo(...)`などの呼び出しに渡した無名の関数は、名前がないので見ない。
生成の関数は`@frontend/api/endpoints/`からimportした名前で見分けるので、変数に入れてから渡したoptionsと、生成の関数を包んだ自前の関数は検出しない。

- **`feature-boundaries/no-cross-feature-import`**：`apps/*/src/features/**`で、feature間のimportを禁じる（[フロントエンドアーキテクチャ](architecture.md#境界の検査)）。
- **`ui-composition/no-button-in-link`**：`Link`か`a`の内側の`Button`か`button`と、`Button`の`render`に渡した`Link`か`a`を報告する（[フロントエンドのUIとスタイル](ui-and-style.md#uiの書き方)）。
  `render`に関数を渡す場合は、関数が直接返す`Link`か`a`を報告する。
  要素は名前だけで判定するので、別名でimportしたcomponent、変数に入れてから返す要素、条件演算子で返す要素は検出しない。
- **`ui-composition/no-raw-element`**：`apps/web/**`で、shadcnの部品がある素の要素（`input`、`select`、`option`、`label`、`fieldset`、`legend`、`table`、`thead`、`tbody`、`tr`、`th`、`td`）を報告する。
  `type="hidden"`の`input`は許す。`textarea`などの部品は`packages/ui`に無いので表に無く、報告しない。
  素の要素の部品が`packages/ui`に無いときは、`vp exec shadcn add`で足してから、`lint/ui-composition.js`の表に載せる（[フロントエンドのUIとスタイル](ui-and-style.md#uiの書き方)）。
  `react/forbid-elements`は、`jsx-a11y.components`の対応づけを通して`Input`も`input`として報告するため使えない（`Input`などの部品を報告しないことは、fixtureの`raw-elements.tsx`が確かめる）。
  表の部品が`packages/ui`からexportされ、`jsx-a11y.components`が同じ要素へ対応づけていることは、`frontend/lint/workspace-layout.test.js`が確かめる。
- **`react-rules/no-effect`**：`react`の`useEffect`、`useLayoutEffect`、`useInsertionEffect`、`useEffectEvent`の、名前付きimportと再export、default importの名前（`React.useEffect`）の参照、分割代入を報告する（[Effectの禁止](routing-and-state.md#effectの禁止)）。
  自前の関数で包んだEffectは検出しない。
- **`react-rules/no-memoization`**：`react`の`memo`、`useMemo`、`useCallback`を、`no-effect`と同じ形（名前付きimport、再export、`React.memo`の参照、分割代入）で報告し、`packages/ui`だけで外す（[手書きのメモ化の禁止](routing-and-state.md#手書きのメモ化の禁止)）。
  自前の関数で包んだ呼び出しは検出しない。
  報告はimportの指定子に付くので、理由を書いたdisableはそのファイルのすべての使用に効く。
- **`react/jsx-no-constructed-context-values`**：Providerの`value`を`useMemo`で包めと指示するので、`apps/**`でoffにする（[ADR-156](../adr/ADR-156-ban-hand-written-memoization-in-frontend.md)）。
- **`react-rules/no-hook-definition`**：`apps/*/src/features/**`で、custom Hookの定義（名前が`use`で始まる関数）を報告し、`features/*/hooks/**`とテストファイルだけで外す。
  テストファイルでは、`renderHook`のwrapperなどの補助のHookを書ける。
  `createFormHook`が返す`useAppForm`は関数ではなく関数を返す呼び出しの結果なので対象外である。
- **`react-rules/hook-returns-object`**：`features/*/hooks/**`だけで、名前が`use`で始まるexportした関数がobject literal以外を返すと報告する（[featureのHook](file-roles/feature-hook.md#必須の記述)）。
  アロー関数の式の本体は戻り値とみなす。
- **`component-props/no-props-parameter`**：componentの最初の引数を分割代入せず、型の参照、型のliteral、交差型の注釈を付けた1つの名前で受けると報告する。
- **`component-props/inline-props-type`**：componentの最初の引数の型に、同じファイルで宣言したinterfaceかtype aliasを使うと報告する（[featureのcomponent](file-roles/feature-component.md#必須の記述)）。
  importした型（`ErrorComponentProps`）と、`Omit`などの型の関数は許す。
- **`component-props/boolean-prop-name`**：名前が`Props`で終わる型と、componentの引数の型のliteralで、boolean（`undefined`か`null`との和を含む）のpropが`is`、`has`、`can`、`should`で始まらないと報告する（[componentの命名と設計](component-design.md#命名)）。
  `packages/ui/**`では外す。
- **`test-queries/no-test-id`**：JSXの`data-testid`の属性と、名前が`ByTestId`で終わる関数の呼び出しを報告する（[フロントエンドのテストと検証](testing.md#書き方)）。
- **`generated-api/no-mutation-callbacks-in-options`**：生成の関数に渡した`mutation`のoptionsの`onSuccess`、`onError`、`onSettled`を報告する（[mutationの後のcache](routing-and-state.md#mutationの後のcache)）。
- **`generated-api/require-mutation-notice`**：生成の`use<Operation>()`から取り出した`mutate`（別名と、`mutation.mutate(...)`の形を含む）を、第2引数なしで呼ぶと報告する。
  通知のcallbackを渡し忘れると、失敗が利用者に伝わらない（[操作の結果の通知](routing-and-state.md#操作の結果の通知)）。
  `mutateAsync`は対象にしない。
  名前だけで見分けるので、別の変数へ渡し直した`mutate`、`useX().mutate(...)`、`mutate(variables, undefined)`は検出しない。
- **`generated-api/no-handwritten-query-key`**：`apps/*/src/**`で、`queryKey`に配列のliteralを書くと報告し、`src/api/**`だけで外す。
- **`generated-api/no-query-fn-override`**：`apps/*/src/**`で、生成の関数の引数に`queryFn`を書くと報告し、`src/api/**`だけで外す（[ルーティング](routing-and-state.md#ルーティング)）。

docsのチェックリストの「Oxlint で検査」に挙げた規則がLintの設定で有効かどうかは、`frontend/lint/docs-rule-claims.test.js`が検査する。
この文書と他の docs が挙げる自作の規則の ID と anchor は、`frontend/lint/docs-rule-ids.test.js`が検査する。
featureのファイルの置き場所は、Lintではなく`frontend/lint/feature-layout.test.js`が検査する。
検査は`task fe-verify`とCIで走り、`task fe-check`では走らない。
次の規則を、パスの一覧に対して確かめる。

- `features/`の直下にファイルを置かない。
- featureの直下に`.tsx`を置かない。
- featureの直下のディレクトリは`pages`、`components`、`hooks`だけにする。
- `pages/`と`hooks/`の下にサブディレクトリを作らない。
- `*-page.tsx`は`pages/`にだけ置く。
- `pages/`に置くのは`*-page.tsx`とテストだけにする。
- `hooks/`に置くのは`use-*.ts`とテストだけにする。

組み合わせた結果は、`frontend/lint/lint-config.test.js`が`frontend/lint/fixtures/`の違反例と正しい例を実際の設定でLintして確かめる。

`../../apps/web/src/...`のように相対パスでpackageの外へ出るimportは、pnpmの解決を通らないので、`package.json`に依存を書かないことでは止まらない（[フロントエンドアーキテクチャ](architecture.md#現在の構成)）。
このimportは`import/no-relative-parent-imports`が止める。
`ui`からアプリ、`api`から`ui`、アプリから別のアプリへの相対パスのimportを、`lint-config.test.js`がfixtureで確かめる。

規則のoptionを追加または変更するときは、optionが許す範囲のすぐ外側の書き方を拒否するfixtureも置く。
optionの名前から許す範囲を推測せず、規則の文書とfixtureで確かめる。
jsPluginやoverrideの挙動を試すときも、一時ディレクトリへ設定を手で複製せず、fixtureを足して`frontend`で`vp test run --dir lint lint-config`を実行する。

## frontendの外のinfrastructure

`infrastructure/`は`frontend/pnpm-workspace.yaml`の`../infrastructure`でworkspaceのメンバーになるが、`frontend/`の下にない。
`vp lint`と`vp check`は`..`を含むpathを受け付けず、ルートの設定も読まない。
そのため`infrastructure/vite.config.ts`が、整形（`sortImports`）、型検査、既定のlintだけを自分で設定し、`task fe-check`が`infrastructure/`で`vp check`を実行する。
アプリ向けの厳しい規則は当てない。
設定をルートにだけ置く[ADR-092](../adr/ADR-092-split-frontend-into-vite-plus-workspace.md)から外れる理由は、[ADR-148](../adr/ADR-148-deliver-frontend-with-s3-and-cloudfront.md)にある。
`frontend/lint/workspace-layout.test.js`は、`infrastructure/`にも依存の版（`catalog:`）とcoverageの下限を求め、読んでよいpackageを`@frontend/delivery`だけにする。

## Lintを通る書き方

関数はすべてアロー関数で書く。
名前を付ける関数は、トップレベルでもcomponentやHookの中でも`const`に代入する（`func-style`の`"expression"`）。関数宣言は書かない。
その場で渡すコールバックもアロー関数で書く（`prefer-arrow-callback`）。
`.tsx`でジェネリックなアロー関数を書くときは、型引数の後ろにカンマを付ける（`<T,>(items: readonly T[]) => ...`）。`.ts`では`<T>`と書く。
`const`に代入するアロー関数には、戻り値の型を書く（`typescript/explicit-function-return-type`、`allowExpressions: true`）。
関数型の注釈を付けた変数（`const f: Formatter = (value) => ...`）と、callbackは対象外である。
`const`に代入した関数式と、`export default`の関数宣言は、jsPluginの`function-style/arrow-only`が禁じる。オブジェクトのpropertyに渡す関数式（field groupの`render`）は対象外である。
ドメインの振る舞いに関数型（`type RolePolicy = (member: Member) => Decision`）があるときは、その型を変数に付けて実装する。
どの関数がドメインの振る舞いかはlintで判定できないので、レビューで確かめる。
推論された型が長すぎて書き下せないとき（TanStack Formの`form`など）だけ、理由を付けて`typescript/explicit-function-return-type`を行単位で抑制してよい。
featureの`schemas.ts`のzodのschemaは、overrideが外すので抑制しない。

```tsx
const MemberRow = ({
  member,
  onSelect,
}: {
  member: { id: string; code: string };
  onSelect: (id: string) => void;
}): ReactElement => {
  const handleSelect = (): void => {
    onSelect(member.id);
  };
  return <Button onClick={handleSelect}>{member.code}</Button>;
};

const onChange: ChangeEventHandler<HTMLInputElement> = (event) => {
  setCode(event.target.value);
};
```

event handlerからPromiseを返す関数を呼ぶときは、handlerの中で`void`を付けた文にする。

```tsx
<Button
  onClick={() => {
    void refetch();
  }}
/>
```

`void`を付けてよいのは、次のPromiseに限る。

- rejectしないPromise（生成Hookの`refetch`と、`src/api`の`invalidateQueries`、`refetchQueries`）。
- 失敗を内部で処理したPromise。
- `onSubmit`が例外を投げない（`mutate`を使う）場合の`form.handleSubmit()`。

`typescript/no-misused-promises`と`typescript/strict-void-return`は既定のまま有効であり、async関数をJSXのevent handlerに直接渡さない。

`undefined`の判定は`x === undefined`と`x !== undefined`で書く。

`exactOptionalPropertyTypes`の下で、optionalな値を生成されたrequest型へ渡すときは、`&&`形の条件付きspreadで書く。

```ts
const params = { ...(cursor !== undefined && { cursor }) };
```

検査Taskの仕様は[Lintとテストのリファレンス](../tooling/lint-and-test.md#フロントエンド)にある。

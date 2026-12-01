---
type: Convention
title: フロントエンドのLint設定
description: Oxlintの規則の例外と調整、ファイルの範囲ごとの制限、Lintを通る書き方を定め、フロントエンドのコードを書くとき、Lintの規則を緩めるか判断するときに読む。
tags: [convention, frontend, lint]
---

# フロントエンドのLint設定

Oxlintの設定の正本は[`frontend/vite.config.ts`](../../frontend/vite.config.ts)の`lint`である。
カテゴリをすべてエラーにし、次の規則だけを無効化または調整する（[ADR-034](../adr/ADR-034-pin-frontend-runtime-and-enforce-oxlint-categories.md)）。
ファイルの範囲ごとの制限はoverrideで効かせ、規則のoptionを変えるときは許す範囲のすぐ外側を拒否するfixtureも置く。

`radix`、`no-new-wrappers`、`typescript/consistent-type-definitions`、`import/no-relative-parent-imports`はカテゴリ指定で有効なので、個別に列挙しない。

OxlintとOxfmtの設定は、workspaceのルートの`frontend/vite.config.ts`の`lint`と`fmt`だけに置き、`apps/web/vite.config.ts`には置かない（[ADR-092](../adr/ADR-092-split-frontend-into-vite-plus-workspace.md)）。
packageの側に`lint`がないため、`vp lint`はルートと`apps/web`のどちらで実行してもルートの設定を使う。
packageの`vite.config.ts`に`lint`か`fmt`があると、`vp lint`をpackageで単体実行したときにルートの規則が黙って外れる。
そのため`frontend/lint/workspace-layout.test.js`が、`apps/*`と`packages/*`のすべての`vite.config.ts`に`lint`と`fmt`がないことを確かめる。
`better-tailwindcss/*`が読むCSSは、packageごとのoverrideが、設定ファイルの場所から作った絶対パスで渡す。
`apps/web/**`は`apps/web/src/style.css`を、`packages/ui/**`は`packages/ui/src/style.css`を指すので、実行する場所によらず同じく解決する。
`apps/web/src/style.css`は`@frontend/ui/style.css`を読み込むため、アプリのCSSからもテーマの変数を解決できる。

## 例外と調整

理由は[ADR-034](../adr/ADR-034-pin-frontend-runtime-and-enforce-oxlint-categories.md)にある。

- **automatic JSX runtimeとReactの書き方**：`react/react-in-jsx-scope`、`react/forbid-component-props`、`react/jsx-max-depth`、`react/jsx-props-no-spreading`をoffにする。
- **JSXのファイル**：`react/jsx-filename-extension`で`.jsx`と`.tsx`を許可する。
- **exportの形**：`import/no-default-export`、`import/no-named-export`、`import/prefer-default-export`、`import/exports-last`、`import/group-exports`をoffにする。
- **CSSの読込**：`import/no-unassigned-import`で`**/*.css`を許可する。
- **modernな構文**：`oxc/no-async-await`、`oxc/no-optional-chaining`、`oxc/no-rest-spread-properties`をoffにする。
- **型の明示**：`typescript/explicit-module-boundary-types`、`typescript/prefer-readonly-parameter-types`、`typescript/promise-function-async`をoffにする。
- **`void`**：`no-void`を`allowAsStatement: true`にする（後述）。
- **`undefined`**：`no-undefined`をoffにし、`x === undefined`で比較する。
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
- **Tailwindのclass**：`better-tailwindcss/enforce-canonical-classes`を有効にし、classを正規形にそろえる（`--fix`で直せる）。
  `better-tailwindcss/enforce-shorthand-classes`は有効にしない。
  jsPluginの`tailwind-classes/no-dynamic-class-name`は、`className`の中で値からclass名を組み立てるテンプレートリテラル（`` `pl-${depth}` ``、`` `${tone}${depth}` ``）を禁じる（[フロントエンドのUIとスタイル](ui-and-style.md#uiの書き方)）。
  objectや配列からclassを選ぶkey（`` tones[`${tone}-strong`] ``）は対象にしない。
  関数の引数に渡すkey（`` tones.get(`${tone}-strong`) ``）は報告するため、classはobjectか配列に並べて選ぶ。
  `className`の外で組み立てた文字列と、`cn()`に渡す変数は検出しない。
- **lintを止めるコメント**：jsPluginの`disable-reason/require-disable-reason`は、`oxlint-disable`、`oxlint-disable-next-line`、`oxlint-disable-line`、`eslint-disable`、`eslint-disable-next-line`、`eslint-disable-line`のコメントに、同じ行の`-- <理由>`を求める。
  理由を前の行や、ブロックコメントの次の行に書いても、規則は報告する。
  生成物（`routeTree.gen.ts`と`packages/api/src/generated/**`）は、Lintの対象外なので検査しない。
  `reportUnusedDisableDirectives`は、使われていないコメントを止める別の検査である。
- **`lint/**`**：`import/no-nodejs-modules`、`new-cap`、`typescript/no-unsafe-assignment`、`typescript/no-unsafe-call`、`typescript/no-unsafe-member-access`をoffにし、Nodeのglobalを許した`no-undef`を有効にする。
  `lint/**`のJSDocの型の注釈は消さない。
- **`packages/ui/**`**：`shadcn/no-restyle`、`shadcn/no-arbitrary-values`、`shadcn/require-static-classes`、`react/only-export-components`をoffにする。
  Base UIをimportできるのはこのpackageだけで、`apps/**`では禁止する。
- **shadcnの部品の認識**：`@shadcn/lint`は、アプリの`components.json`の`aliases.ui`（`@frontend/ui`）と、ルートの`settings.shadcn.componentImports`（`^@frontend/ui(/|$)`）の両方で、`@frontend/ui`からimportした部品を認識する。
  認識した部品の`className`に、部品が持つ見た目のclass（`p-4`など）を渡すと`shadcn/no-restyle`が報告し、`mt-2`のような配置のclassは許す。
- **`jsx-a11y`を部品へ効かせる**：`settings["jsx-a11y"].components`で`Link`を`a`、`Button`を`button`に対応づけ、中身が空の`Link`と`Button`を`anchor-has-content`と`control-has-associated-label`が報告するようにする。
  `jsx-a11y/anchor-is-valid`は`specialLink: ["to"]`にして、`<Link to>`を有効なリンクとして扱う（この規則だけで、ほかの規則は`href`を見る）。`<a href="#">`は引き続き報告する。
  `<Link to onClick>`は`no-static-element-interactions`などが報告する。
  `packages/ui`の部品が`components`に載っているかは、`frontend/lint/workspace-layout.test.js`が確かめる。
  名前を変えたimport（`Link as RouterLink`）は`components`に載らず、検査されない。
- **`apps/*/src/routes/**`**：`react/only-export-components`をoffにする。
- **テストファイル**：`react/jsx-no-literals`と`import/max-dependencies`をoffにする。

生成物の`apps/*/src/routeTree.gen.ts`と`packages/api/src/generated/**`は、Lint、整形、coverageから外す。
`packages/api/src/generated/**`はjscpdとKnipの対象からも外す。
違反を含むfixtureの`lint/fixtures/**`は、Lint、整形、Knipから外し、ルートのテストの`--exclude`でテストの収集からも外す。

## ファイルの範囲ごとの制限

`no-restricted-imports`、`no-restricted-globals`、`no-restricted-properties`は、overrideごとにoptionが置き換わり、マージされない。
そのため禁止の一覧をルートの`vite.config.ts`の定数に分け、overrideごとに組み合わせている。
同じファイルに複数のoverrideが一致すると、後のoverrideのoptionだけが効くので、overrideの並び順を変えるときは組み合わせ結果を確かめる。
アプリのoverrideの`no-restricted-imports`は`restrictedImports`で組む。
`restrictedImports`がsuspenseのHookの禁止を足すので、optionを直接書くとこの禁止が落ちる。

| 対象のファイル                              | `no-restricted-imports`                                                                                    | `no-restricted-globals`と`no-restricted-properties` |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| すべて（top-level）                         | Base UI、テスト用部品、テレメトリSDK、suspenseのHook                                                       | HTML sink、network                                  |
| `apps/web/src/api/**`                       | api、Base UI、テスト用部品、テレメトリSDK、suspenseのHook                                                  | top-levelを引き継ぐ                                 |
| `apps/web/src/api/use-suspense-query.ts`    | api、Base UI、テスト用部品、テレメトリSDK、生成のsuspense Hook                                             | top-levelを引き継ぐ                                 |
| `apps/web/src/i18n/**`                      | i18n、Base UI、テスト用部品、テレメトリSDK、suspenseのHook                                                 | top-levelを引き継ぐ                                 |
| `apps/web/src/components/**`                | component、入口以外の`@frontend/api`、Base UI、テスト用部品、テレメトリSDK、suspenseのHook                 | top-levelを引き継ぐ                                 |
| `apps/web/src/lib/**`                       | lib、入口以外の`@frontend/api`、Base UI、テスト用部品、テレメトリSDK、suspenseのHook                       | top-levelを引き継ぐ                                 |
| `apps/web/src/lib/telemetry.ts`             | lib、入口以外の`@frontend/api`、Base UI、テスト用部品、suspenseのHook                                      | top-levelを引き継ぐ                                 |
| `apps/web/src/features/**`                  | feature、Base UI、テスト用部品、テレメトリSDK、suspenseのHook                                              | top-levelを引き継ぐ                                 |
| `apps/web/src/features/*/hooks/**`          | feature、画面とcomponent、Base UI、テスト用部品、テレメトリSDK、suspenseのHook                             | top-levelを引き継ぐ                                 |
| `apps/web/src/features/*/*.ts`              | feature、React、React package、画面、component、hook、Base UI、テスト用部品、テレメトリSDK、suspenseのHook | top-levelを引き継ぐ                                 |
| `apps/web/src/features/*/{form,queries}.ts` | feature、React、画面、component、hook、Base UI、テスト用部品、テレメトリSDK、suspenseのHook                | top-levelを引き継ぐ                                 |
| `packages/ui/**`                            | テスト用部品、テレメトリSDK                                                                                | top-levelを引き継ぐ                                 |
| `packages/api/**`                           | Base UI、テスト用部品、テレメトリSDK                                                                       | HTML sinkだけ                                       |
| テストファイルと`src/testing/**`            | Base UI、テレメトリSDK、suspenseのHook                                                                     | top-levelを引き継ぐ                                 |
| 各領域のテストファイル                      | 上の各領域の層の制限（テスト用部品を除く）、Base UI、テレメトリSDK、suspenseのHook                         | top-levelを引き継ぐ                                 |

各禁止の中身は次のとおりである。

- **共有層**：`@/features/**`、`@/routes/**`、`@/routeTree.gen`。
- **入口以外の`@frontend/api`**：`@frontend/api/**`のうち、`api-error`、`csrf`、`unauthorized-redirect`以外。
  `components`と`lib`が使える入口は、この3つだけである。
- **component、api、i18n、lib**：共有層の禁止に加えて、同じ段と上の段の層を`@/<層>`と`@/<層>/**`の両方で禁止する。
  段の定義は[フロントエンドアーキテクチャ](architecture.md#依存方向)にあり、`vite.config.ts`の`appLayerTiers`が持つ。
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
- **`form.ts`と`queries.ts`**：Reactと画面、component、hookは禁止し、`@tanstack/react-form`と`@tanstack/react-query`は許可する。
  別の役割であり、moduleではない（[feature の module](file-roles/feature-module.md)）。
- **Base UI**：`@base-ui/**`。
  `@frontend/ui`からimportする。`packages/ui/**`のproduction sourceだけが許す。
- **テスト用部品**：`msw`、`msw/**`、`@frontend/api/mocks/**`、`@/testing/**`、`@testing-library/**`。
- **suspenseのHook**：`@tanstack/react-query`の`useSuspenseQuery`、`useSuspenseQueries`、`useSuspenseInfiniteQuery`と、生成のsuspense Hook。
  TanStackのsuspenseのHookは、dataがあると再取得の403を投げない。
  `@/api/use-suspense-query`の`useSuspenseQuery`に生成の`get<Operation>SuspenseQueryOptions()`を渡して読む（[状態表示の分担](routing-and-state.md#状態表示の分担)）。
  TanStackの`useSuspenseQuery`をimportできるのは`src/api/use-suspense-query.ts`だけである。
- **生成のsuspense Hook**：`@frontend/api/endpoints/**`の、名前が`^use\w+Suspense$`に一致するimport（`useListOrdersSuspense`など）。
  中でTanStackの`useSuspenseQuery`を呼ぶ。
- **テレメトリSDK**：`@grafana/*`。
  `src/lib/telemetry.ts`を通して呼ぶ（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。
  静的importと`import()`の両方を検出する。
- **HTML sink**：globalの`DOMParser`、`innerHTML`などのHTML系property、`document.write`、`document.writeln`。
- **network**：globalの`fetch`と`XMLHttpRequest`、`window.fetch`、`globalThis.fetch`。
  `@frontend/api`の生成clientを使う。`packages/api/**`だけが許可される。

テストファイルは、テスト用部品の制限だけが外れる。
`apps/web/src/{api,i18n,components,lib,features}`のテストは、領域ごとの層の制限を受ける。
`features`のテストは、featureがrouteを参照する制限だけを受ける。
`packages/ui`のテストファイルもこのoverrideに当たるため、Base UIのimportは禁止のままである。

`apps/web/e2e/**`では、Playwright TestのAPIにvitest pluginの規則が当たるため、`vitest/consistent-test-filename`と`vitest/prefer-importing-vitest-globals`を外す。

feature間のimportは、これとは別にjsPluginの`feature-boundaries/no-cross-feature-import`が`apps/*/src/features/**`のファイルで禁じる（[フロントエンドアーキテクチャ](architecture.md#境界の検査)）。

linkとbuttonの入れ子は、jsPluginの`ui-composition/no-button-in-link`がすべてのファイルで禁じる（[フロントエンドのUIとスタイル](ui-and-style.md#uiの書き方)）。
`Link`か`a`の内側の`Button`か`button`と、`Button`の`render`に渡した`Link`か`a`を報告する。
`render`に関数を渡す場合は、関数が直接返す`Link`か`a`を報告する。
要素は名前だけで判定するので、別名でimportしたcomponentは検出しない。
変数に入れてから返す要素と、条件演算子で返す要素も検出しない。

`useEffect`、`useLayoutEffect`、`useInsertionEffect`、`useEffectEvent`は、jsPluginの`react-rules/no-effect`がすべてのファイルで禁じる（[フロントエンドのルーティングと状態管理](routing-and-state.md#effectの禁止)）。
`react`からの名前付きimportと再export、default importの名前（`React.useEffect`）の参照、分割代入を報告する。
自前の関数で包んだEffectは検出しない。

featureのcustom Hookの定義（`use`で始まる名前の関数宣言と、その名前の変数に代入したアロー関数と関数式）は、jsPluginの`react-rules/no-hook-definition`が`apps/*/src/features/**`で禁じ、`features/*/hooks/**`とテストファイルだけで外す。
テストファイルでは、`renderHook`のwrapperなどの補助のHookを書ける。
変数宣言は初期値が関数のものだけを見る（`as`と`satisfies`は外して見る）。`createFormHook`が返す`useAppForm`は関数ではなく関数を返す呼び出しの結果なので対象外である。
`features/`の外には効かない。

docsのチェックリストの「Oxlint で検査」に挙げた規則がLintの設定で有効かどうかは、`frontend/lint/docs-rule-claims.test.js`が検査する。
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
アプリのsourceとテストのすべてのoverrideに禁止を足すときは、overrideごとに違反のfixtureを置く。
1つのoverrideで禁止を書き落としても、ほかのoverrideのfixtureは失敗しないためである。

## Lintを通る書き方

関数はすべてアロー関数で書く。
名前を付ける関数は、トップレベルでもcomponentやHookの中でも`const`に代入する（`func-style`の`"expression"`）。関数宣言は書かない。
その場で渡すコールバックもアロー関数で書く（`prefer-arrow-callback`）。
`.tsx`でジェネリックなアロー関数を書くときは、型引数の後ろにカンマを付ける（`<T,>(items: readonly T[]) => ...`）。`.ts`では`<T>`と書く。
`const`に代入するアロー関数には、戻り値の型を書く（`typescript/explicit-function-return-type`、`allowExpressions: true`）。
関数型の注釈を付けた変数（`const f: Formatter = (value) => ...`）と、callbackは対象外である。
`const`に代入した関数式と、`export default`の関数宣言は、jsPluginの`function-style/arrow-only`が禁じる。オブジェクトのpropertyに渡す関数式（field groupの`render`）は対象外である。
ドメインの振る舞いに関数型（`type OrderPolicy = (order: Order) => Decision`）があるときは、その型を変数に付けて実装する。どの関数がドメインの振る舞いかはlintで判定できないので、レビューで確かめる。
推論された型が長すぎて書き下せないとき（TanStack Formの`form`など）だけ、理由を付けて`typescript/explicit-function-return-type`を行単位で抑制してよい。

```tsx
const OrderRow = ({ order }: OrderRowProps): ReactElement => {
  const handleSelect = (): void => {
    onSelect(order.id);
  };
  return <Button onClick={handleSelect}>{order.code}</Button>;
};

const onChange: ChangeEventHandler<HTMLInputElement> = (event) => {
  setCode(event.target.value);
};
```

event handlerからPromiseを返す関数を呼ぶときは、handlerの中で`void`を付けた文にする。

```tsx
<Button
  onClick={() => {
    void queryClient.invalidateQueries({ queryKey: getListOrdersQueryKey() });
  }}
/>
```

`void`を付けてよいのは、次のPromiseに限る。

- rejectしないPromise（`invalidateQueries`、`refetchQueries`、`refetch`）。
- 失敗を内部で処理したPromise。
- `onSubmit`が例外を投げない（`mutate`を使う）場合の`form.handleSubmit()`。

`typescript/no-misused-promises`と`typescript/strict-void-return`は既定のまま有効であり、async関数をJSXのevent handlerに直接渡さない。

`undefined`の判定は`x === undefined`と`x !== undefined`で書く。

`exactOptionalPropertyTypes`の下で、optionalな値を生成されたrequest型へ渡すときは、`&&`形の条件付きspreadで書く。

```ts
const params = { ...(cursor !== undefined && { cursor }) };
```

検査Taskの仕様は[Lintとテストのリファレンス](../tooling/lint-and-test.md#フロントエンド)にある。

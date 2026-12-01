---
type: Convention
title: フロントエンドのUIとスタイル
description: UI primitive と業務 component の置き場所、アクセシビリティ、style の配置を定め、component、style、アクセシビリティを追加または変更するときに読む。
tags: [convention, frontend, ui, accessibility]
---

# フロントエンドのUIとスタイル

feature に依存しない UI primitive だけを `packages/ui`（`@frontend/ui`）に置き、shadcn の Base UI 版と Tailwind CSS で実装する。
native semantics と Base UI のアクセシビリティを維持する。
共通の global style と feature 固有 style の配置を分ける。
button の見た目の link は `buttonVariants` で書き、shadcn の primitive は最初に使う時点で `packages/ui` へ追加する。

## UIとスタイル

featureに依存しないUI primitiveは `packages/ui`（`@frontend/ui`）に置き、shadcnのBase UI版とTailwind CSSで実装する。
アプリは部品ごとに `import { Button } from "@frontend/ui/button"` と書く。
barrelの `index.ts` は作らない。
`@base-ui/**` をimportできるのは `packages/ui` のproduction sourceだけで、アプリのコードはprimitiveを通して使う。

業務データ、API型、feature固有の文言を扱うcomponentは `packages/ui` に置かない。
`@frontend/ui` はアプリと `@frontend/api` を参照しない。
`@frontend/ui` も `exports` で `src` を直接公開し、ビルドしない。

共有primitiveを組み合わせた業務componentは、利用するfeatureの `components` に置く。

componentは関数componentだけで書く。
クラスcomponentはOxlintの `react/prefer-function-component` が検査し、`task fe-check` とCIで失敗にする。

HTMLの意味と標準操作を優先し、button、label、heading、tableなどのnative semanticsを不要な `div` とARIAで置き換えない。

Base UIが提供するkeyboard操作、focus管理、ARIA属性を維持し、見た目のためにアクセシビリティを削らない。

Tailwindの読込とテーマの変数（`--background` などのtokenと `@theme`）は `packages/ui/src/style.css` に置く。
アプリの `style.css` は、これを `@import "@frontend/ui/style.css"` で読み込み、`@source "../../../packages/ui/src"` で `@frontend/ui` のclassを走査させる。
`@source` を書かないと、`@frontend/ui` の部品のclassがCSSに出ない。
Tailwindの自動検出が、アプリのdirectoryの外にある `packages/ui` を走査しないためである。
このとき型検査とlintは通ったまま、見た目だけが壊れる。
`frontend/lint/workspace-layout.test.js` が、`apps/*/src/style.css` のすべてに `packages/ui/src` を指す `@source` があることを確かめる。
feature固有styleは対象componentの近くへ置く。

## UIの書き方

- **buttonの見た目のlink**：`<Link className={buttonVariants(...)}>` で書く。
  `Button` の `render` にlinkを渡すと、Base UIがroleを `button` に上書きするため使わない。
  `<Link><Button /></Link>` のような入れ子も作らない。
  どちらもOxlintの `ui-composition/no-button-in-link` が検査する（[フロントエンドのLint設定](lint-config.md#ファイルの範囲ごとの制限)）。
- **空状態、確認dialog、skeleton**：shadcnの `Empty`、`AlertDialog`、`Skeleton` を、最初に使う時点でregistryから `packages/ui` へ追加する。
- **読み込み中の表示**：skeletonの装飾は `aria-hidden` にし、読み込み中の文言を一つだけ支援技術に伝える。
- **live region**：状態の変化を読み上げる領域にはlintの推奨どおり `<output>` を使う（`components/route-pending.tsx`）。
- **アプリで使わないclass**：`apps/web` では次のclassを使わない。variant（`md:`）と負の値（`-z-10`）を付けた形も含め、Oxlintの `better-tailwindcss/no-restricted-classes` が検査する。`packages/ui` の部品は重なりと読み込み中の表示を持つため、この禁止を受けない。
  - `space-x-*` と `space-y-*`：親を `flex` か `grid` にし、`gap-*` で間隔を空ける。
  - `z-*`：重なりを持つ `@frontend/ui` の部品を使う。
  - `animate-pulse`：読み込み中は `<output>` の文言で伝える（`RoutePending`）。skeletonが要るときは `@frontend/ui` の `Skeleton` を使う。
- **値で変わるclass**：`` `pl-${depth}` `` のように値からclass名を組み立てない。
  Tailwindはソースに完全な文字列として現れるclassだけを生成するため、組み立てたclassはstyleが当たらない。
  完全なclass名を並べた配列やobjectから選ぶ。
  `className` の中のテンプレートリテラルはOxlintの `tailwind-classes/no-dynamic-class-name` が検査する。

## shadcnの部品の追加

部品は `packages/ui` で、`vp exec shadcn add <部品名>` を実行して追加する。
`packages/ui/components.json` の `aliases.ui` が `@frontend/ui` なので、出力先は `packages/ui/src/<部品名>.tsx` になる。
`aliases.ui` が解決できるように、`packages/ui/tsconfig.json` の `paths` に `@frontend/ui` と `@frontend/ui/*` を書いている。
`exports` の `"./*": "./src/*.tsx"` が、追加した部品（`.tsx`）をそのまま公開する。
`"./*.test": null` があるので、テストファイルは公開されない。
`hooks` や `lib` の `.ts` のファイルを追加したときは、`exports` に `"./lib/utils"` と同じ形の行を足す。足さないと、`packages/ui` の中では解決しても、アプリからは import できない。

追加したあとは、次を確かめる。

- 生成されたファイルは整形されていないので、`task fe-format` で整形する。
- registryの部品が使う依存（`dialog` の `lucide-react` など）は、`packages/ui/package.json` に自動では入らない。
  `task fe-knip` が未宣言の依存として報告するので、`packages/ui/package.json` に足す。
  アプリもその依存を使っているときは、版を `pnpm-workspace.yaml` の `catalog:` に移し、両方の `package.json` に `"catalog:"` と書く（[フロントエンドアーキテクチャ](architecture.md#現在の構成)）。
- `@frontend/ui` は公開した部品の未使用exportもKnipで報告する。
  アプリが使わない部品は追加しない。

アプリの `components.json` は、`@shadcn/lint` が `@frontend/ui` の部品を認識するための設定で、`aliases.ui` を `@frontend/ui` にしている。
アプリでは `shadcn add` を実行しない。
ルートの `settings.shadcn.componentImports` でも、import元が `@frontend/ui` の部品を認識させる。
認識した部品への `className` は `shadcn/no-restyle` が検査し、部品が持つ見た目のclassを検出する（[フロントエンドのLint設定](lint-config.md#例外と調整)）。

素の要素（`a`や`button`など）を包む部品を追加したら、ルートの`frontend/vite.config.ts`の`lint.settings["jsx-a11y"].components`に、JSXの名前と包む要素を足す。
`packages/ui`に部品を足しても自動では増えないので、足し忘れは`frontend/lint/workspace-layout.test.js`が落ちて知らせる（[フロントエンドのLint設定](lint-config.md#例外と調整)）。素の要素を包まない部品を足したら、そのテストから除く。

## shadcnの部品の更新

写した部品は依存ではないので、上流が変わってもDependabotは知らせない。
Dependabotが上げるのはCLIの `shadcn`（`packages/ui/package.json`）の版だけで、`packages/ui/src` の部品は変わらない。

次のときに、`packages/ui` で `vp exec shadcn add <部品名> --diff` を実行する。

- 部品を直す前。
- Dependabotが `shadcn` の版を上げたとき。

`--diff` は何も書き込まず、上流の部品とこちらのファイルの差を出す。
importの並びと書き方（`@frontend/ui/lib/utils` と `cn` など）は、追加後に `task fe-format` と設定で変えているため、差として出る。
その差は取り込まない。
上流の振る舞いやclassの変更だけを、手で `packages/ui/src/<部品名>.tsx` に取り込む。

取り込んだあとは、追加のときと同じく `task fe-format` と `task fe-knip` を実行する。

## 関連資料

- [ADR-025: shadcn/uiのBase UI版とTailwind CSSを採用する](../adr/ADR-025-adopt-shadcn-base-ui-and-tailwind.md)
- [shadcn/ui: Button（As Link）](https://ui.shadcn.com/docs/components/base/button#as-link)
- [shadcn/ui: Empty](https://ui.shadcn.com/docs/components/base/empty)

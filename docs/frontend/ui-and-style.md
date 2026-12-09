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
- **素の要素**：`input`、`select`、`label`、`fieldset`、`table`系は、`@frontend/ui`の`Input`、`NativeSelect`、`Label`、`FieldSet`、`Table`系で書く。
  Oxlintの `ui-composition/no-raw-element` が、表に載せた12の要素を検査する（[フロントエンドのLint設定](lint-config.md#ファイルの範囲ごとの制限)）。
  表に無い素の要素（`textarea`など）で部品が要るときは、先に`packages/ui`へ追加し、表に載せる。
- **通知**：`<output>`の中身は文章の要素（`strong`と`span`）に限るので、`ProblemNotice`は`Alert`にしない。`Alert`の部品は`div`で、`output`に入れると内容モデルに反する。
- **遷移のリンクの選択中の表示**：状態の絞り込みのようなリンクは、`buttonVariants`の`variant`と太字で選択中を表す（状態の絞り込みのlinkの並び）。
- **空状態、確認dialog、skeleton**：shadcnの `Empty`、`AlertDialog`、`Skeleton` を、最初に使う時点でregistryから `packages/ui` へ追加する。
  `Empty` は追加済みで、上流から1点変えている。
  `EmptyTitle` は、`div` ではなく見出しの要素にし、`level`（1から3）で選ぶ。
  `level` が 1 のときは文字も大きくする（`shadcn/no-restyle` が呼び出し側の `className` を禁じるため）。
  `--diff` で上流と比べるときは、この差を残す。
- **サイドバー、シート、アバター、ツールチップ**：`Sidebar` は、アプリが使う部品だけを残して上流から削っている。
  `Sheet` は左から開く形だけを残し、`Avatar` は `AvatarFallback` までにしている。
  デスクトップで閉じた形は、幅 3rem のアイコンだけの帯（上流の `collapsible="icon"`）だけにし、`collapsible` の prop と、画面の外へずらす形は持たない。
  縁を押して開閉する `SidebarRail` と、帯のメニューで項目名を出すツールチップは持つ。
  帯では項目名が見えないので、`SidebarMenuButton` の `tooltip` を必須にしている。
  ツールチップはリンクの名前と同じ文字を見せるだけなので、`aria-hidden` にして読み上げから外す。
  外さないと、ポータルで `body` に出るツールチップの文字がランドマークの外の内容になり、axe の `region` が報告する。
  上部と下部に置く操作できない行（テナント、ログインした利用者）は `SidebarIdentity` で書く。
  `SidebarIdentity` は、帯では `media`（アイコンやアバター）だけを見せ、`children` の文字を `sr-only` にして読み上げに残す。
  アプリは開閉の状態で変える class（`group-data-[state=collapsed]:` など）を書かない。
  Oxlint の `better-tailwindcss/no-restricted-classes` が報告する（[フロントエンドのLint設定](lint-config.md#例外と調整)）。
  Cookie への開閉の保存と、キーボードショートカットは持たない。
  `Tooltip` は上流のままにし、`TooltipProvider` は `SidebarProvider` が置く。
  文言は `packages/ui` に持てないので、`Sidebar` の `label` と `mobileDescription`、`SidebarTrigger` と `SidebarRail` の `aria-label`、`SidebarMenuButton` の `tooltip` を呼び出し側が渡す。
  選択中のメニューは、リンクの `aria-current="page"` で表す。
  `--diff` で上流と比べるときは、これらの差を残す。
  必要になった部品は、そのときに上流から足す。
- **読み込み中の表示**：skeletonの装飾は `aria-hidden` にし、読み込み中の文言を一つだけ支援技術に伝える。
- **live region**：状態の変化を読み上げる領域にはlintの推奨どおり `<output>` を使う（`components/route-pending.tsx`）。
- **アプリの間隔、重なり、読み込み中の表示**：`apps/web` では、要素の間隔を親の `flex` か `grid` の `gap-*` で空け、重なりは `@frontend/ui` の部品に任せる。
  読み込み中は `<output>` の文言で伝え（`RoutePending`）、skeletonが要るときは `@frontend/ui` の `Skeleton` を使う。
  間隔、重なり、読み込み中の表示を直接書くclassはOxlintの `better-tailwindcss/no-restricted-classes` が報告し、一覧と範囲は[フロントエンドのLint設定](lint-config.md#例外と調整)にある。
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
- 生成されたファイルは関数宣言で書かれているので、アロー関数に書き換え、戻り値の型を足す（[Lintの設定](lint-config.md#lintを通る書き方)）。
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

## Storybook

部品と、部品を組んだ画面は Storybook で見る。
部品を足したら、`packages/ui/src/<部品>.stories.tsx` に story も足す（[Storybook](storybook.md)）。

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

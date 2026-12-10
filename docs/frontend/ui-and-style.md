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
- **通知**：操作の結果の通知は、[操作の結果の通知](routing-and-state.md#操作の結果の通知)に従ってToastで出す。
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
  上部に置く操作できない行（テナント）は `SidebarIdentity` で書く。
  `SidebarIdentity` は、帯では `media`（アイコンやアバター）だけを見せ、`children` の文字を `sr-only` にして読み上げに残す。
  下部のログインした利用者のメニューを開くボタンは `size="lg"` の `SidebarMenuButton` で、帯ではアバターだけにして `tooltip` に名前を渡す。
  アプリは開閉の状態で変える class（`group-data-[state=collapsed]:` など）を書かない。
  Oxlint の `better-tailwindcss/no-restricted-classes` が報告する（[フロントエンドのLint設定](lint-config.md#例外と調整)）。
  Cookie への開閉の保存と、キーボードショートカットは持たない。
  `Tooltip` は上流のままにし、`TooltipProvider` は `SidebarProvider` が置く。
  文言は `packages/ui` に持てないので、`Sidebar` の `label` と `mobileDescription`、`SidebarTrigger` と `SidebarRail` の `aria-label`、`SidebarMenuButton` の `tooltip` を呼び出し側が渡す。
  選択中のメニューは、リンクの `aria-current="page"` で表す。
  `SidebarMenuButton` の `size` は `default` と `lg` だけを持ち、`variant` は持たない。
  狭い画面のシートの中の `SidebarMenuButton` は、押すとシートを閉じる。
  ポップアップを開くボタン（`aria-haspopup` を持つもの）は、シートを閉じるとシートの中のポップアップも消えるので、閉じない。
  ポップアップの項目から操作を送るときは、送る前に `useSidebar` の `setIsOpenMobile(false)` でシートを閉じる（`features/tenancy/components/tenant-switcher.tsx`）。
  modal のシートは、開いた時点にあった失敗の通知の読み上げの写しを、閉じるまで `aria-hidden` にするためである。
  `--diff` で上流と比べるときは、これらの差を残す。
  必要になった部品は、そのときに上流から足す。
- **ドロップダウンメニュー**：`DropdownMenu` は、Base UI の Menu の Root、Trigger、Content（portal、positioner、popup）、Group、Label、Item だけを残している。
  メニューは閉じると消え、既定では `body` の直下へ描画される。
  `body` の直下の内容は landmark の外になり、axe の `region` が報告するので、`DropdownMenuContent` の `container` に landmark の中の要素を渡す（上流にない prop である）。
  サイドバーの利用者のメニューは、利用者の欄の `SidebarMenuItem` の中へ描画する。
  メニューの項目からフォームを送るときは、フォームをメニューの外に置き、項目を `nativeButton` と `render` で、`type="submit"` と `form` 属性を持つ `button` にする（`features/tenancy/components/sidebar-current-user.tsx`）。
  `render` には、要素ではなく、受け取った props を広げて要素を返す関数を渡す。
  中身のない要素を渡すと、Oxlint の `jsx-a11y/control-has-associated-label` が、名前のない control として報告するためである。
- **パンくず**：`Breadcrumb` は、上流から `BreadcrumbEllipsis` を削り、2点を変えている。
  文言は `packages/ui` に持てないので、`Breadcrumb` の `aria-label` を呼び出し側が渡す（上流は英語の `breadcrumb` を持つ）。
  `BreadcrumbPage` は、上流の `role="link"` と `aria-disabled` を外し、`aria-current="page"` だけを持つ。
  現在の画面を、押せないリンクとして読み上げさせないためである。
  遷移する項目は、`BreadcrumbLink` の `render` にTanStack Routerの `Link` を渡す。
  `Link` は既定でpathの前方一致で `aria-current="page"` を付けるので、上位の項目の `Link` には `activeOptions={{ exact: true }}` を渡す。
  `BreadcrumbLink` は `jsx-a11y.components` で `a` に対応づくので、`href` を持たない `BreadcrumbLink` を `jsx-a11y/anchor-is-valid` が報告する。
  `render` に `Link` を渡す行だけ、理由を書いて止める（`components/app-breadcrumb.tsx`）。
  `--diff` で上流と比べるときは、これらの差を残す。
- **データテーブル**：`DataTable`（`data-table.tsx`）は shadcn の registry の部品ではなく、shadcn の Data Table の手順（`Table` と TanStack Table の組み合わせ）に沿って `packages/ui` に書いた部品である。
  `shadcn add` では足せず、`--diff` で上流と比べる対象もない。
  上流の手順と違い、列の cell を TanStack Table の `flexRender` で描かず、列の `renderCell` を関数として呼ぶ。
  `flexRender` は cell の関数を component として描くので、描画のたびに作り直した関数では cell の中身が作り直され、入力の focus が外れる。
  文言は `packages/ui` に持てないので、ページ送りの領域とボタンの名前、位置の文言を、呼び出し側が `labels` で渡す。
  使い方は[テーブル画面のページング](table-screens.md)に従う。
- **Toast**：`Toast` は、上流から `ToastAction` を削り、`Toaster` と `toast` だけを export する。
  アプリは操作のボタンを持つ通知を出さないためである。
  文言は `packages/ui` に持てないので、`Toaster` の `label`（通知の領域の名前）と `closeLabel`（閉じるボタンの名前）を呼び出し側が渡す。
  上流の閉じるボタンは英語の `aria-label="Close toast"` を持ち、Base UI の領域は英語の `aria-label="Notifications"` を持つ。
  `Toast` の `[transform:…]` の class は、`transform-[…]` に書き換えている。
  Oxlint の `better-tailwindcss/enforce-canonical-classes` が、短く書ける class として報告するためである。
  `ToastClose` の `render` の既定値は、要素ではなく、受け取った props を広げて `Button` を返す関数にしている。
  要素を既定値にすると、Oxlint の `react/no-object-type-as-default-prop` と `jsx-a11y/control-has-associated-label` が報告するためである。
  `ToastIcon` は、`if` の並びと `null` を、種類からアイコンを引く表と `undefined` に書き換えている。
  `if` の並びは Oxlint の `max-statements` の上限（10）を超え、`null` は `unicorn/no-null` が報告するためである。
  `--diff` で上流と比べるときは、これらの差を残す。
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

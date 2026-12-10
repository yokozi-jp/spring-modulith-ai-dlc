---
type: Convention
title: ダークモード
description: 明暗の配色の定義方法と、OS設定への追従、手動の切替の優先順位、保存先、適用の時機を定める規約。配色やthemeを変えるとき、ダークモードの切替を変えるときに読む。
tags: [convention, frontend, ui, theme, accessibility, future-arch-guidelines]
---

# ダークモード

明暗の配色はsemantic tokenの値として定義し、`<html>` の `light` か `dark` のclassで切り替える。
初期値はOSの `prefers-color-scheme` にし、headerの切替で利用者が選んだ値をOSの設定より優先してlocalStorageの `theme` に保存する。

## 配色の定義

- 明暗の配色は `packages/ui/src/style.css` のsemantic token（`--background` など）の値として定義し、componentに具体的な色を書かない（[ADR-025](../adr/ADR-025-adopt-shadcn-base-ui-and-tailwind.md)）。
- 各tokenは `light-dark(<ライト>, <ダーク>)` で1つだけ定義し、`:root` の `color-scheme` が値を選ぶ。
  `:root` は `color-scheme: light dark` なので、classがない間はOSの設定に従う。
  `:root.light` と `:root.dark` は、`color-scheme` を片方に固定する。
- Tailwind CSSの `dark` variantは、`@custom-variant dark (&:where(.dark, .dark *))` で同じclassに従わせる。
  media queryの既定の `dark` variantのままにすると、利用者がOSと逆の配色を選んだときに、tokenとvariantの明暗が食い違う。
- buildしたCSSでは、Lightning CSSが `light-dark()` を変数とmedia queryの組へ書き換える。
  書き換えた後も、classとOSの設定の組ごとの値は変わらない。
- 明暗の両方で、文字と操作要素の視認性とcontrastを確認する。
  文字と背景の組は、E2Eのaxeが、OSの設定と利用者の選択の組ごとに確かめる（[アクセシビリティの検査](../e2e/testing-strategy.md#アクセシビリティの検査)）。
  hover、focus、無効の状態の組と、文字でない操作要素の境界（WCAGの1.4.11）は、axeが確かめないので手で確認する。たとえばダークのdestructiveのButtonのhoverは、`--background`の上で約4.36:1である。
- 画像は明暗のどちらの背景でも見えるよう、背景を透過できる形式（SVG、PNG、WebPなど）にする。

## 手動の切替

- 初期値はOSの設定にし、アプリシェルのheaderの右端に切替のボタン（`components/theme-toggle.tsx`）を置く。
  押すと今の明暗の逆を選ぶ。
  選べる値はライトとダークの2つで、OSの設定に従う状態へ戻す操作は置かない。
- ボタンの名前とアイコンは、押すと切り替わる先を表す（「ダークモードに切り替える」と月のアイコンなど）。
- 利用者が切替で選んだ値は、その後にOSの設定が変わっても、OSの設定より優先する。
  選んだ値がない間は、OSの設定の変化に追従する。
- 選んだ値はlocalStorageの `theme` に `light` か `dark` で保存し、使えない場合はmemoryへfallbackする（[ブラウザに保持するデータとキャッシュ](browser-storage-and-cache.md)）。
  ほかの値は、選んだ値がないものとして扱う。
  読み書きは `lib/theme.ts` だけが行い、componentは `localStorage` を呼ばない。
- 開いている別のtabは、`storage` eventで選択を読み直し、配色を合わせる。
- 配色は利用者ごとではなくブラウザごとの表示設定なので、logoutで消さない。
- 別のブラウザ、別のデバイス、別のdomainと設定を共有する要件がある場合だけ、設定をサーバーに保存する。
- サーバーが配色ごとに応答を変える必要がある場合だけ、設定をCookieで送る。
- `main.tsx` が、最初の描画とTemporalのpolyfillの読み込みより前に `initTheme()` を呼び、`<html>` に `light` か `dark` のclassを1つ付ける。
  Storybookの `preview.tsx` も同じく呼ぶ。
- CSPがinline scriptを許可しないため、`index.html` にinline scriptを書かない（[ADR-014](../adr/ADR-014-use-same-origin-spa-security-boundary.md)）。
  bundleしたscriptが動くまでの背景は `color-scheme: light dark` によってOSの配色になるので、保存した値がOSの設定と違うと、読み込みの直後に一瞬だけOSの配色が見えることがある。

## 出典

- フューチャー株式会社「Webフロントエンド設計ガイドライン」（[アーキテクチャ設計ガイドライン](https://future-architect.github.io/arch-guidelines/documents/forWebFrontend/web_frontend_guidelines.html)、commit `e309a6d`）、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)
- このリポジトリの規約に合わせて抜粋、再構成、改変している。取り込みの方針は [ADR-040](../adr/ADR-040-import-future-architecture-guidelines.md) に従う。

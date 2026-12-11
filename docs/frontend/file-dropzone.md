---
type: Convention
title: ファイルのdropzone
description: ファイルをドラッグ＆ドロップとファイル選択で受け取る画面の、windowのdragoverとdropの扱い、dropで読む値、キーボードで選べる入力の併設、acceptの位置づけ、プレビューの書き方を定める規約。ファイルを選ぶ画面やdropzoneを作るときに読む。
tags: [convention, frontend, file, security, accessibility]
---

# ファイルのdropzone

ファイルを受け取る画面では、`window`のファイルの`dragover`と`drop`を`preventDefault()`し、dropで読むのは`dataTransfer.files`だけにする。
dropzoneには`<input type="file">`を併設し、キーボードとclickでも選べるようにする。
`accept`は案内であり、検証はサーバーで行う。

保存先、CSP、配信するoriginは[ADR-158](../adr/ADR-158-store-files-in-s3-and-deliver-from-a-separate-origin.md)に従う。
アップロードの方式とサーバー側の検査は[ファイルのアップロードとダウンロード](../web-api/file-transfer.md)に従う。

## dropzoneの外に落としたとき

ファイルをdropzoneの外へ落とすと、ブラウザはそのファイルを開き、画面が遷移して入力中のフォームを失う。
これを防ぐために、`window`の`dragover`と`drop`の両方で`preventDefault()`を呼ぶ。
文字列をinputやtextareaへdropする操作を止めないように、`event.dataTransfer?.types.includes("Files")`のときだけ呼ぶ。
`dragover`で呼ばないと、ブラウザは`drop`を発火せず、既定の動作でファイルを開く。

登録はアプリの入口（`main.tsx`）で一度だけ行う。
Effectは使えない（[Effectの禁止](routing-and-state.md#effectの禁止)）。
componentの中で登録すると、dropzoneが増えるたびにlistenerが重複する。

## dropで読む値

dropで読むのは`dataTransfer.files`だけにする。
`dataTransfer.getData("text/html")`の値をDOMへ入れると、XSSになる。
`innerHTML`は禁止してあるが、この値の読み取りは別なので、Lintの規則が止める（[Lintの設定](lint-config.md)の「DataTransferのHTML」）。

`file.name`は利用者が決めた値なので、信頼しない。
表示するときはReactのテキストとして描画し、HTMLとして解釈させない。
保存するときの名前は、サーバーが決める。

## キーボードとclickで選べる入力

ドラッグできない利用者（キーボード、スクリーンリーダー、スマホ）が選べるように、`<input type="file">`を併設する。
dropとinputの`change`は、同じ関数にfilesを渡す。
dropzoneのclickとEnterは、inputを開く。

## acceptとclientの検査

`accept`は、ファイル選択のダイアログに種類を案内するだけで、dropしたファイルを止めない。
`accept`も、clientでのサイズと種類の検査も、利用者へ早く知らせるための案内である。
許可する種類とサイズの検証は、サーバーが署名付きURLを発行するときに行う（[署名付きURLの制約](../web-api/file-transfer.md#署名付きurlの制約)）。

## プレビュー

選んだ画像のプレビューには、`URL.createObjectURL(file)`の`blob:`のURLを`<img src>`に渡す。
`img-src`に`blob:`を足す変更は、[ブラウザのCSP](../web-api/file-transfer.md#ブラウザのcsp)に従う。
不要になったら、ref callbackのcleanupで`URL.revokeObjectURL`を呼んで解放する。

SVGを含め、ファイルの内容を`innerHTML`や`srcDoc`へ入れない。
SVGは`<img>`でだけ表示する。
`<img>`に読み込んだSVGの中のscriptは実行されない。

## E2Eでの確認

dropzoneを持つ画面は、E2Eで次を確かめる。

- dropzoneの外へファイルをdropしても、ページが遷移しない。
- inputやtextareaへ文字列をdropすると、文字列が入る。
- dropzoneへdropしたファイルと、inputで選んだファイルが、同じ処理に渡る。
- キーボードだけで、ファイルを選べる。

---
type: Convention
title: ファイルのアップロードとダウンロード
description: APIでファイルを送受信する方式、署名付きURLを使う手順と発行時の制約、アップロードしたファイルの検査を定める規約。画像や文書などのファイルを扱う機能を設計するときに読む。
tags: [convention, web-api, file, future-arch-guidelines]
---

# ファイルのアップロードとダウンロード

数KB程度の小さなファイルはBase64でJSONの値に含め、それより大きなファイルはオブジェクトストレージの署名付きURLで直接送受信する。
署名付きURLは、短い有効期限とメソッド、Content-Type、サイズの制約を付けて発行する。
アップロードはメタデータの登録をもって完了とし、内容の検査を通るまでファイルを利用可能にしない。

## 保存先と配信

保存先はAmazon S3で、フロントエンドを配信するバケットとは別の非公開バケットにする（[ADR-157](../adr/ADR-157-store-files-in-s3-and-deliver-from-a-separate-origin.md)）。
このリポジトリは、署名付きURLの方式をまだ実装していない。

- **アップロード**：ブラウザは署名付きURLへ`fetch`のPUTで送り、`credentials: "omit"`を指定する。
  署名には`Content-Type`と`Content-Length`を含める。
  HTMLのformのPOSTは使わない。
- **保存先のCORS**：`AllowedOrigins`はアプリの公開originを一つだけ、`AllowedMethods`は`PUT`だけにする。
  `*`を使わない。
- **配信**：アプリとは別のregistrable domainのCloudFrontから、署名付きURLでだけ返す。
  アプリと同じoriginや同じregistrable domainのsubdomainから返さない。
- **配信の応答のヘッダ**：`Content-Disposition: attachment`、`X-Content-Type-Options: nosniff`、`Content-Security-Policy: default-src 'none'; sandbox`、`Cross-Origin-Resource-Policy: cross-origin`を付ける。
  配信するドメインはCookieを受け取らず、`Set-Cookie`を返さない。

## ブラウザのCSP

署名付きURLで直接送受信するので、[ADR-014](../adr/ADR-014-use-same-origin-spa-security-boundary.md)のCSPを、アップロードの機能を実装する変更で次のとおり変える。

| directive     | 変更後                                                    |
| ------------- | --------------------------------------------------------- |
| `img-src`     | `'self' data: blob: https://<配信のドメイン>`             |
| `connect-src` | `'self' https://<バケット>.s3.<リージョン>.amazonaws.com` |
| `form-action` | 変えない                                                  |

`blob:`は選んだファイルのプレビューに使う。
二つのoriginは環境で変わるので、`@frontend/delivery`の`htmlHeaders`の引数で渡す。
`*.amazonaws.com`のようなワイルドカードを使わない。
`Cross-Origin-Embedder-Policy`は導入していない。
導入するときは、配信の応答の`Cross-Origin-Resource-Policy: cross-origin`が画像の表示を保つことを確かめる。

画面側の扱いは[ファイルのdropzone](../frontend/file-dropzone.md)に従う。

## 方式の選択

- **数KB程度のファイル**（サムネイルなど）：Base64でエンコードし、JSONの項目の値に入れる。
  ダウンロードでは、`<img>`の`src`へそのまま設定できるデータURIの形式で返す。
- **それ以外のファイル**：オブジェクトストレージの署名付きURLを発行し、クライアントがオブジェクトストレージと直接送受信する。

## アップロードの手順

1. クライアントがAPIに署名付きURLの発行を依頼する。
2. APIが制約を付けた署名付きURLを発行して返す。
3. クライアントが署名付きURLへファイルをアップロードする。
4. クライアントがAPIにファイルのメタデータ（参照できる権限、検索用のタグなど）を登録する。

メタデータの登録をもって、アップロードの完了とする。

## 署名付きURLの制約

署名付きURLは、URLを知っていれば誰でも使えるため、次の制約を付けて発行する。

- **有効期限**：1分から5分程度に短くする。
- **HTTPメソッド**：アップロードではPOSTまたはPUTに限定する。
- **Content-Type**：拡張子とメディアタイプを検証し、許可する種類（`.png`、`.jpeg`、`.webp`など）に絞る。
- **Content-Length**：許可するサイズ（100MBまでなど）を検証してから発行する。
- **送信元**：社内ネットワークからの利用に限る場合は、保存先のアクセス制御で送信元IPを制限する。

## アップロードしたファイルの検査

拡張子とメディアタイプは偽装できるため、必要に応じてファイルの内容を検証する。
画像のEXIFは、個人情報とセキュリティの観点から削除する。
社内向けのシステムでも、リスク評価の結果に応じてマルウェアを検査する。
検査は保存先のアップロード完了イベントを契機に実行し、不合格のファイルは削除または隔離する。

## 出典

- フューチャー株式会社「Web API設計ガイドライン」（[アーキテクチャ設計ガイドライン](https://future-architect.github.io/arch-guidelines/documents/forWebAPI/web_api_guidelines.html)、commit `e309a6d`）、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)
- このリポジトリの規約に合わせて抜粋、再構成、改変している。
  取り込みの方針は [ADR-040](../adr/ADR-040-import-future-architecture-guidelines.md) に従う。

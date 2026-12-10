---
type: Convention
title: ファイルのアップロードとダウンロード
description: APIでファイルを送受信する方式、署名付きURLを使う手順と発行時の制約、保存先と配信するoriginと応答のheader、ブラウザのCSP、アップロードしたファイルの検査を定める規約。画像や文書などのファイルを扱う機能を設計するときに読む。
tags: [convention, web-api, file, future-arch-guidelines]
---

# ファイルのアップロードとダウンロード

数KB程度の小さなファイルはBase64でJSONの値に含め、それより大きなファイルはS3の署名付きURLでアップロードし、別ドメインのCloudFrontの署名付きURLで返す（[ADR-157](../adr/ADR-157-store-files-in-s3-and-deliver-from-a-separate-origin.md)）。
署名付きURLは、短い有効期限とメソッド、Content-Type、サイズの制約を付けて発行する。
アップロードはメタデータの登録をもって完了とし、内容の検査を通るまでファイルを利用可能にしない。
画面側の扱いは[ファイルのdropzone](../frontend/file-dropzone.md)に従う。

## 方式の選択

- **数KB程度のファイル**（サムネイルなど）：Base64でエンコードし、JSONの項目の値に入れる。
  ダウンロードでは、`<img>`の`src`へそのまま設定できるデータURIの形式で返す。
- **それ以外のファイル**：アップロードはS3の署名付きPOSTでクライアントが直接送り、ダウンロードはCloudFrontの署名付きURLで返す。

## アップロードの手順

1. クライアントがAPIに署名付きPOSTの発行を依頼する。
2. APIが制約を付けた署名付きPOST（URLとformの項目）を発行して返す。
3. クライアントが署名付きPOSTのURLへ、`FormData`でファイルを送る。
4. クライアントがAPIにファイルのメタデータ（参照できる権限、検索用のタグなど）を登録する。

メタデータの登録をもって、アップロードの完了とする。

## 署名付きURLの制約

署名付きURLは、URLを知っていれば誰でも使えるため、次の制約を付けて発行する。

- **有効期限**：1分から5分程度に短くする。
- **HTTPメソッド**：アップロードはPOSTに限定する。
- **Content-Type**：拡張子とメディアタイプを検証し、許可する種類（`.png`、`.jpeg`、`.webp`など）に絞る。
  署名付きPOSTのpolicyに、`Content-Type`の完全一致の条件を入れる。
- **Content-Length**：許可するサイズ（100MBまでなど）を検証してから発行する。
  署名付きPOSTのpolicyに、`content-length-range`を入れる。
- **key**：利用者のファイル名を含めず、APIが決めたIDにする。
- **送信元**：社内ネットワークからの利用に限る場合は、アップロードを保存先のアクセス制御で、ダウンロードを配信のdistributionのWAFで、送信元IPを制限する。

## 保存先と配信

保存先はAmazon S3で、次の二つの非公開バケットにする。
どちらも、フロントエンドを配信するバケットとは別にする。

- **アップロード用**：ブラウザだけが書き込む。
  配信には使わない。
- **配信用**：検査を通ったファイルを、検査の処理だけが新しいオブジェクトとして書き込む。
  CloudFrontはこのバケットだけを読む。

アップロードは、ブラウザが`fetch`の`POST`で`FormData`を送り、`credentials: "omit"`を指定する。
`fetch`は`packages/api/**`だけが使えるので、送信の呼び出しはそこに置く。
アップロード用バケットのCORSは、`AllowedOrigins`にアプリの公開originを一つだけ、`AllowedMethods`に`POST`だけを指定し、`*`を使わない。

ダウンロードは、アプリとは別のregistrable domainのCloudFrontから、署名付きURLでだけ返す。
アプリと同じoriginや、同じregistrable domainのsubdomainから返さない。
配信の応答には、次のheaderを付ける。

- `Content-Disposition: attachment`
- `X-Content-Type-Options: nosniff`
- `Content-Security-Policy: default-src 'none'; sandbox`
- `Cross-Origin-Resource-Policy: cross-origin`
- `Strict-Transport-Security: max-age=31536000`

配信するドメインは、Cookieを受け取らず、`Set-Cookie`を返さない。

## ブラウザのCSP

アップロードの機能を実装する変更で、CSPを次のとおりに変える。

| directive     | 変更後                                                    |
| ------------- | --------------------------------------------------------- |
| `img-src`     | `'self' data: blob: https://<配信のドメイン>`             |
| `connect-src` | `'self' https://<バケット>.s3.<リージョン>.amazonaws.com` |
| `form-action` | 変えない                                                  |

二つのoriginは環境で変わるので、`@frontend/delivery`の`htmlHeaders`の引数で渡す。
`*.amazonaws.com`のようなワイルドカードを使わない。
`Cross-Origin-Embedder-Policy`は導入していない。

## アップロードしたファイルの検査

拡張子とメディアタイプは偽装できるため、必要に応じてファイルの内容を検証する。
画像のEXIFは、個人情報とセキュリティの観点から削除する。
社内向けのシステムでも、リスク評価の結果に応じてマルウェアを検査する。
検査は保存先のアップロード完了イベントを契機に実行し、合格したファイルだけを配信用バケットへ書く。
不合格のファイルは削除または隔離する。

## 出典

- フューチャー株式会社「Web API設計ガイドライン」（[アーキテクチャ設計ガイドライン](https://future-architect.github.io/arch-guidelines/documents/forWebAPI/web_api_guidelines.html)、commit `e309a6d`）、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)
- このリポジトリの規約に合わせて抜粋、再構成、改変している。
  取り込みの方針は [ADR-040](../adr/ADR-040-import-future-architecture-guidelines.md) に従う。

---
type: ADR
title: 'ADR-157: ファイルを S3 に置き、署名付き URL で直接送り、Cookie の届かない別のドメインの CloudFront から返す'
description: ファイルの保存先を S3 にし、アップロードを署名付き URL への fetch の PUT、配信を別の registrable domain の CloudFront の署名付き URL にする決定。CSP の img-src と connect-src に足す値、保存先の CORS、配信の応答のヘッダ、COEP を導入しない前提での画像表示を定める。
tags: [adr, security, csp, file, aws, s3, cloudfront]
---

# ADR-157: ファイルを S3 に置き、署名付き URL で直接送り、Cookie の届かない別のドメインの CloudFront から返す

## Status

Proposed

## Date

2026-12-10

## Context

[ファイルのアップロードとダウンロード](../web-api/file-transfer.md)は、署名付き URL で直接送受信する方式とサーバー側の検査を定めている。
一方で、保存先の選定と、ブラウザ側の CSP、配信する origin は決まっていない。
決まっていないと、アップロードを実装する人が次の問題に当たる。

- CSP は `img-src 'self' data:` なので、選んだ画像を `URL.createObjectURL` でプレビューすると、`blob:` の URL が拒否される。
- CSP は `connect-src 'self'` なので、保存先へ `fetch` で送れない。
- 利用者のファイルを同一オリジンから返すと、SVG や HTML による保存型 XSS が、セッションの Cookie を持つ origin で動く。

配信する origin の選択には、既存の判断が二つ効く。

[ADR-066](ADR-066-harden-csrf-cookie-with-host-prefix.md) と [ADR-136](ADR-136-reject-cross-origin-updates-by-origin-and-fetch-metadata.md) は、`__Host-` の Cookie の書き込みが塞がるのは、同じ registrable domain に信頼できない host を置かないときに限ると述べている。
セッションの Cookie は `__Host-APP_SESSION` である（`application.yaml`）。
利用者のファイルを返す host を、アプリと同じ registrable domain の subdomain に置くと、この前提を自分で破る。

[ADR-148](ADR-148-deliver-frontend-with-s3-and-cloudfront.md) は、本番の配信を S3 と CloudFront に決めた。
AWS を使うことは決まっているので、保存先の候補は S3 になる。

S3 の URL にも制約がある。
`<バケット>.s3.<リージョン>.amazonaws.com` は、`s3.<リージョン>.amazonaws.com` が Public Suffix List に載っているので、バケットごとに別の site になる（2026-12-10 に一覧で確かめた）。
一方、S3 は応答の `X-Content-Type-Options` を付けられない。
CloudFront の Response Headers Policy は、`nosniff` と任意の custom header を付けられる。

[ADR-132](ADR-132-add-corp-and-coop-to-delivered-security-headers.md) は、API の応答に `Cross-Origin-Resource-Policy: same-origin` を付ける。
`Cross-Origin-Embedder-Policy` は導入していない。
CORP はブラウザが no-cors の応答に適用するので、配信するファイルの応答に `same-origin` を付けると、アプリの `<img>` が読めなくなる。

## Decision

### 保存先

ファイルの保存先を Amazon S3 にする。
フロントエンドを配信する S3 とは別のバケットにし、Block Public Access を有効にして非公開にする。
バケットは、署名付き URL と、`file-transfer.md` が検査の契機にする完了イベントに使う。

### アップロード

ブラウザは、署名付き URL へ `fetch` の PUT で送る。
HTML の form の POST は使わないので、CSP の `form-action` は変えない。
`fetch` には `credentials: "omit"` を指定し、保存先へ Cookie を送らない。
署名付き URL には、`Content-Type` と `Content-Length` を署名に含める。
S3 は、署名したとおりでない PUT を拒否するので、`file-transfer.md` の Content-Type とサイズの制約を S3 が強制する。

### 保存先の CORS

バケットの CORS は、次のとおりにする。

| 項目             | 値                                                         |
| ---------------- | ---------------------------------------------------------- |
| `AllowedOrigins` | アプリの公開 origin を一つだけ（完全一致。`*` を使わない） |
| `AllowedMethods` | `PUT`                                                      |
| `AllowedHeaders` | `Content-Type` と、署名に含めたヘッダ                      |
| `ExposeHeaders`  | `ETag`                                                     |
| `MaxAgeSeconds`  | 3600                                                       |

これは S3 の CORS で、[ADR-014](ADR-014-use-same-origin-spa-security-boundary.md) の「同一オリジンを維持する間は CORS を有効にしない」が対象にする API の CORS ではない。
API は変えない。

### 配信

利用者のファイルは、アプリとは別の registrable domain の CloudFront から返す。
この CloudFront は、アップロード先と同じバケットを Origin Access Control で読み、署名付き URL（trusted key group）でだけ返す。
署名付き URL は API が、利用者の権限を確かめてから発行する。
有効期限は `file-transfer.md` の署名付き URL と同じ 1 分から 5 分にする。

配信の応答には、Response Headers Policy で次のヘッダを付ける。
`Content-Disposition` と `Content-Security-Policy` は、origin の応答に同じヘッダがあっても上書きする。

| ヘッダ                         | 値                            | 止めるもの                                        |
| ------------------------------ | ----------------------------- | ------------------------------------------------- |
| `Content-Disposition`          | `attachment`                  | ブラウザが文書として開くこと                      |
| `X-Content-Type-Options`       | `nosniff`                     | Content-Type の推測による HTML や script の解釈   |
| `Content-Security-Policy`      | `default-src 'none'; sandbox` | 文書として開かれても、script と同一 origin の権限 |
| `Cross-Origin-Resource-Policy` | `cross-origin`                | アプリの `<img>` が読めなくなること               |

配信するドメインは `Set-Cookie` を返さず、アプリの Cookie も届かない。
cache policy と origin request policy は、Cookie を転送しない。

`Content-Disposition: attachment` は、`<img src>` のようなサブリソースの読み込みを妨げない。
画像は、`attachment` のままアプリの画面に表示できる。

### CSP

アップロードの機能を実装する変更で、`htmlHeaders` の CSP を次のとおりにする。

| directive     | 今             | 変更後                                                    |
| ------------- | -------------- | --------------------------------------------------------- |
| `img-src`     | `'self' data:` | `'self' data: blob: https://<配信のドメイン>`             |
| `connect-src` | `'self'`       | `'self' https://<バケット>.s3.<リージョン>.amazonaws.com` |
| `form-action` | `'self' <IdP>` | 変えない                                                  |

`blob:` は、利用者が選んだファイルの `URL.createObjectURL` のプレビュー用で、環境で変わらない。
`https://<配信のドメイン>` と `https://<バケット>.s3.<リージョン>.amazonaws.com` は環境で変わるので、IdP の origin と同じく `HtmlHeadersOptions` の引数で渡し、`origin` の検査を通す。
`*.amazonaws.com` のようなワイルドカードは使わない。
ほかの利用者のバケットへ送れてしまい、データの持ち出し先になるためである。

`frame-src` と `object-src` は変えない。
配信するファイルを iframe や object で表示しない。

### COEP を導入しない前提での画像の表示

`Cross-Origin-Embedder-Policy` は導入しない。
このとき、配信のドメインの画像を `<img>` で表示するのに、CORS の設定は要らない。
配信の応答の CORP は `cross-origin` にする。
API の応答の `same-origin`（ADR-132）は API の応答だけに付き、配信の応答へは及ばない。

将来 COEP の `require-corp` を導入しても、配信の応答は CORP が `cross-origin` なので、画像の表示は壊れない。
アップロードの `fetch` は CORS のリクエストなので、COEP の影響を受けない。
この二つはブラウザの仕様から読んだ結論で、実装の変更で `/verify-demo` を使い、Chromium で確かめる。

## Consequences

### Positive

- 利用者のファイルが、セッションの Cookie が届く origin でも、同じ registrable domain でも動かない。
  保存型 XSS が起きても、`__Host-APP_SESSION` と CSRF のトークンに届かない。
- 配信の応答のヘッダは Response Headers Policy が持つので、S3 のオブジェクトの metadata に依存しない。
- アップロードの CSP が、アプリの origin と保存先の origin に限られ、ワイルドカードを含まない。
- 署名付き URL が Content-Type とサイズを強制するので、`file-transfer.md` の制約を S3 が守らせる。

### Negative

- アプリとは別に、ドメインの取得、証明書、DNS の設定が要る。
- CloudFront の distribution が一つ増え、署名の鍵（key group）を管理して回す手順が要る。
- 署名付き URL の有効期限が短いので、一覧の画面は、画像を表示するたびに新しい URL を API から受け取る。
- 環境ごとに、CSP の二つの origin を設定に持つ。

### Neutral

- ローカルの開発とテストで使う保存先（S3 互換のコンテナなど）は、機能の実装で決める。
  CSP の origin が引数なので、保存先を変えても `htmlHeaders` の形は変わらない。
- 署名した `Content-Length` と食い違う PUT を S3 が拒否することは、アップロードの実装で、実際の S3 に対して確かめる。
- アップロードの完了後に内容を検査する手順と、検査を通るまで配信しない規則は、`file-transfer.md` のとおりで、この ADR は変えない。
- 配信するファイルを `fetch` で読む必要が出たら、`connect-src` に配信のドメインを足し、配信の Response Headers Policy に CORS を足す。

## Alternatives Considered

### 選択肢1: アプリと同じ origin で返す

- **Description**：`/files/*` を CloudFront の behavior にして、アプリの origin から返す。
  `Content-Disposition: attachment` と `nosniff` を付ける。
- **Pros**：ドメインと証明書が増えず、CSP の `img-src` に配信の origin を足さずに済む。
- **Cons**：ヘッダの設定が一度でも漏れると、利用者のファイルがセッションの Cookie を持つ origin で動く。
  防御がヘッダ一層になり、ADR-014 が同一オリジンの利点にした分離を、ファイルについては捨てる。

### 選択肢2: アプリの subdomain で返す

- **Description**：`files.<アプリのドメイン>` から返す。
- **Pros**：アプリのドメインの証明書と DNS の枠で済み、`__Host-` の Cookie は subdomain へ届かない。
- **Cons**：利用者のファイルを返す host が同じ registrable domain に入り、ADR-066 と ADR-136 が置いた前提を破る。
  ブラウザが cookie prefix を実装しない場合と、`Sec-Fetch-Site: same-site` の要求を許す場合に、止める層が減る。

### 選択肢3: S3 の署名付き URL を、そのままブラウザへ返す

- **Description**：配信も S3 の署名付き GET にし、`response-content-disposition=attachment` を署名に含める。
- **Pros**：CloudFront と鍵の管理が要らず、`amazonaws.com` の site は PSL でアプリと分かれる。
- **Cons**：S3 は `X-Content-Type-Options` と CSP の `sandbox` を付けられない。
  `file-transfer.md` の検査が求める `nosniff` を満たせない。

### 選択肢4: 署名付き POST で、form から送る

- **Description**：署名付き POST の policy の `content-length-range` でサイズを制限し、保存先へ form で送る。
- **Pros**：サイズの上限を範囲で指定できる。
- **Cons**：form の送信は `form-action` に保存先を足し、ログアウトの redirect と同じ形で CSP を広げる。
  `fetch` の PUT は、`Content-Length` の署名で同じ制約を課せ、CSP の変更が `img-src` と `connect-src` に収まる。

### 選択肢5: S3 以外の保存先

- **Description**：データベースの large object、S3 互換のセルフホストのストレージ、ほかのクラウドのストレージ。
- **Pros**：ローカルで動かしやすい。
- **Cons**：配信が AWS に決まっている（ADR-148）ので、署名付き URL、完了イベント、CloudFront の OAC が一つの基盤で揃う S3 を超える利点がない。
  数 KB の小さなファイルを Base64 で JSON に含める方式は、`file-transfer.md` が別に残す。

## References

- [ファイルのアップロードとダウンロード](../web-api/file-transfer.md)
- [ファイルの dropzone](../frontend/file-dropzone.md)
- [ADR-014: SPA とバックエンドを同一オリジンで公開する](ADR-014-use-same-origin-spa-security-boundary.md)
- [ADR-066: CSRF の Cookie を \_\_Host- の名前にし、SameSite=Lax を付ける](ADR-066-harden-csrf-cookie-with-host-prefix.md)
- [ADR-132: 配信するセキュリティヘッダーに CORP と COOP を足し、HSTS を ADR-014 に揃える](ADR-132-add-corp-and-coop-to-delivered-security-headers.md)
- [ADR-136: 更新系の要求の Origin と Sec-Fetch-Site を CSRF のトークンの前に確かめる](ADR-136-reject-cross-origin-updates-by-origin-and-fetch-metadata.md)
- [ADR-148: フロントエンドを S3 と CloudFront で配信し、配信の約束を一つのパッケージから Vite と CDK へ渡す](ADR-148-deliver-frontend-with-s3-and-cloudfront.md)
- [MDN: Cross-Origin-Resource-Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cross-Origin-Resource-Policy)
- [MDN: CSP sandbox](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/sandbox)
- [AWS: Response headers policies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/understanding-response-headers-policies.html)
- [Public Suffix List](https://publicsuffix.org/list/)

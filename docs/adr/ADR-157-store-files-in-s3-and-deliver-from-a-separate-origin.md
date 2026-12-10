---
type: ADR
title: 'ADR-157: ファイルを S3 に置き、署名付き POST で直接送り、Cookie の届かない別のドメインの CloudFront から返す'
description: ファイルの保存先を S3 にし、アップロードを署名付き POST への fetch、配信を別の registrable domain の CloudFront の署名付き URL にする決定。アップロード用と配信用でバケットを分け、CSP の img-src と connect-src に足す値、保存先の CORS、配信の応答のヘッダ、COEP を導入しない前提での画像表示を定める。
tags: [adr, security, csp, file, aws, s3, cloudfront]
---

# ADR-157: ファイルを S3 に置き、署名付き POST で直接送り、Cookie の届かない別のドメインの CloudFront から返す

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
一方、S3 は応答に `X-Content-Type-Options` と CSP を付けられない。
CloudFront の Response Headers Policy は、これらと任意の custom header を付けられる。

署名付き URL の PUT は、URL が有効な間は何度でも使える。
同じ key へ別の内容を上書きでき、署名していない `Cache-Control` などの標準ヘッダを、S3 がオブジェクトの metadata として保存することもある。
アップロードと配信が同じバケットだと、検査を通った後のファイルが、検査なしに差し替わる。

[ADR-132](ADR-132-add-corp-and-coop-to-delivered-security-headers.md) は、API の応答に `Cross-Origin-Resource-Policy: same-origin` を付ける。
`Cross-Origin-Embedder-Policy` は導入していない。
CORP は no-cors の応答にブラウザが適用するので、配信するファイルの応答に `same-origin` を付けると、アプリの `<img>` が読めなくなる。

## Decision

### 保存先

ファイルの保存先を Amazon S3 にする。
バケットは二つにし、どちらも Block Public Access を有効にして非公開にする。
どちらも、フロントエンドを配信する S3 とは別のバケットにする。

- **アップロード用**：ブラウザだけが書き込む。
  配信には使わない。
- **配信用**：検査を通ったファイルを、検査の処理だけが新しいオブジェクトとして書き込む。
  metadata は検査の処理が決める。
  CloudFront はこのバケットだけを Origin Access Control で読む。

アップロード用バケットへの署名付き URL を使い回されても、配信するファイルは差し替わらない。
`file-transfer.md` の「検査を通るまでファイルを利用可能にしない」が、バケットの権限で成り立つ。

### アップロード

API は署名付き POST（URL と form の項目）を返し、ブラウザは `fetch` に `FormData` を渡して POST する。
`<form>` は使わないので、CSP の `form-action` は変えない。
`fetch` は `credentials: "omit"` で送り、保存先へ Cookie を送らない。
`fetch` は `packages/api/**` だけが使えるので、送信の呼び出しはそこに置く。

署名付き POST の policy には、`key` の完全一致、`Content-Type` の完全一致、`content-length-range`、短い `expiration` を入れる。
`key` は、利用者のファイル名を含まない、API が決めた ID にする。
S3 が policy に合わない POST を拒否するので、`file-transfer.md` の Content-Type とサイズの制約を、S3 が強制する。
PUT は、サイズを範囲で指定できず、署名した `Content-Length` で強制できるかを、このリポジトリでは確かめていないので採らない。

### 保存先の CORS

アップロード用バケットの CORS は、次のとおりにする。

| 項目             | 値                                                         |
| ---------------- | ---------------------------------------------------------- |
| `AllowedOrigins` | アプリの公開 origin を一つだけ（完全一致。`*` を使わない） |
| `AllowedMethods` | `POST`                                                     |
| `AllowedHeaders` | 付けない                                                   |
| `ExposeHeaders`  | 付けない                                                   |

`FormData` の POST は preflight が要らず、完了はメタデータの登録で伝えるので、応答のヘッダを読む必要がない。
これは S3 の CORS で、[ADR-014](ADR-014-use-same-origin-spa-security-boundary.md) の「同一オリジンを維持する間は CORS を有効にしない」が対象にする API の CORS ではない。
API は変えない。

### 配信

利用者のファイルは、アプリとは別の registrable domain の CloudFront から返す。
独自のドメインでも、既定の `*.cloudfront.net` でもよい（`cloudfront.net` は Public Suffix List に載っている）。
この CloudFront は、配信用バケットを Origin Access Control で読み、署名付き URL（trusted key group）でだけ返す。
署名付き URL は API が、利用者の権限を確かめてから発行する。
有効期限は 1 分から 5 分にする。
viewer protocol policy は HTTPS だけにする。

配信の応答には、Response Headers Policy で次のヘッダを付ける。
`Content-Disposition` と `Content-Security-Policy` は、origin の応答に同じヘッダがあっても上書きする。

| ヘッダ                         | 値                            | 止めるもの                                        |
| ------------------------------ | ----------------------------- | ------------------------------------------------- |
| `Content-Disposition`          | `attachment`                  | ブラウザが文書として開くこと                      |
| `X-Content-Type-Options`       | `nosniff`                     | Content-Type の推測による HTML や script の解釈   |
| `Content-Security-Policy`      | `default-src 'none'; sandbox` | 文書として開かれても、script と同一 origin の権限 |
| `Cross-Origin-Resource-Policy` | `cross-origin`                | アプリの `<img>` が読めなくなること               |
| `Strict-Transport-Security`    | `max-age=31536000`            | HTTP への格下げ                                   |

配信するドメインは `Set-Cookie` を返さず、アプリの Cookie も届かない。
cache policy と origin request policy は、Cookie を転送しない。

### CSP

アップロードの機能を実装する変更で、`htmlHeaders` の CSP を次のとおりにする。

| directive     | 変更前         | 変更後                                                    |
| ------------- | -------------- | --------------------------------------------------------- |
| `img-src`     | `'self' data:` | `'self' data: blob: https://<配信のドメイン>`             |
| `connect-src` | `'self'`       | `'self' https://<バケット>.s3.<リージョン>.amazonaws.com` |
| `form-action` | `'self' <IdP>` | 変えない                                                  |

`blob:` は、利用者が選んだファイルの `URL.createObjectURL` のプレビュー用で、環境で変わらない。
二つの origin は環境で変わるので、IdP の origin と同じく `HtmlHeadersOptions` の引数で渡し、`origin` の検査を通す。
`*.amazonaws.com` のようなワイルドカードは使わない。
ほかの利用者のバケットへ送れてしまい、データの持ち出し先になるためである。
`frame-src` と `object-src` は変えない。

ローカルの開発では、ブラウザが S3 互換のコンテナの origin へ直接送る。
ADR-014 の「ブラウザは Vite の一つの origin だけへ接続する」から、ファイルの送信だけが外れる。
CSP の `connect-src` には、その環境の origin を同じ引数で渡す。

### COEP

`Cross-Origin-Embedder-Policy` は導入しない。
配信の応答の CORP が `cross-origin` なので、CORS の設定なしに、配信のドメインの画像を `<img>` で表示できる。
ADR-132 の `same-origin` は API の応答だけに付き、配信の応答へは及ばない。
将来 `require-corp` を導入しても、同じ応答で画像は表示できる。

## Consequences

### Positive

- 利用者のファイルが、セッションの Cookie が届く origin でも、同じ registrable domain でも動かない。
  保存型 XSS が起きても、`__Host-APP_SESSION` と CSRF のトークンに届かない。
- アップロード用の署名付き URL を使い回されても、配信用バケットの検査済みのファイルは差し替わらない。
- 配信の応答のヘッダは Response Headers Policy が持つので、オブジェクトの metadata に依存しない。
- アップロードの CSP が、アプリの origin と保存先の origin に限られ、ワイルドカードを含まない。
- サイズの範囲と Content-Type を、署名付き POST の policy が強制する。

### Negative

- CloudFront の distribution とバケットが増え、署名の鍵（key group）を管理して回す手順が要る。
- 検査を通ったファイルを配信用バケットへ書く処理が要り、アップロードから表示までの時間が、その分延びる。
- 署名付き URL の有効期限が短いので、一覧の画面は、画像を表示するたびに新しい URL を API から受け取る。
- 環境ごとに、CSP の二つの origin を設定に持つ。
- ファイルを返すドメインに独自のドメインを使うなら、取得、証明書、DNS の設定が要る。

### Neutral

- 次の項目は仕様と AWS の文書から読んだ結論で、実装の変更で確かめる。
  ブラウザの項目は `/verify-demo` で Chromium に対して、AWS の項目は実際の AWS で確かめる。
  - `Content-Disposition: attachment` の応答が、`<img src>` のサブリソースとして表示される。
  - CORP が `cross-origin` の応答が、COEP の `require-corp` の下でも表示される。
  - Response Headers Policy の custom header で、`Content-Disposition` を上書きできる。
  - 署名付き POST の policy が、サイズと Content-Type の違反を拒否する。
- ローカルの開発とテストで使う S3 互換のコンテナは、機能の実装で決める。
- 配信するファイルを `fetch` で読む必要が出たら、`connect-src` に配信のドメインを足し、配信の Response Headers Policy に CORS を足す。
- 配信の IP の制限が要るときは、配信の distribution に WAF を付ける。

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
  `file-transfer.md` が求める `nosniff` を満たせない。

### 選択肢4: 署名付き PUT で送る

- **Description**：署名付き URL の PUT に、`Content-Type` と `Content-Length` を署名して送る。
- **Pros**：form の項目を組み立てずに、ファイルを body にそのまま送れる。
- **Cons**：サイズを範囲で指定できず、署名した `Content-Length` を S3 が強制するかを、このリポジトリでは確かめていない。
  署名付き POST の `content-length-range` と `Content-Type` の条件は、S3 の文書にある強制である。
  CSP の変更は、PUT でも POST でも `connect-src` に収まる。

### 選択肢5: アップロードと配信で同じバケットを使う

- **Description**：一つのバケットにブラウザが書き、CloudFront がそのバケットを読む。
- **Pros**：バケットと、検査を通ったファイルを移す処理が要らない。
- **Cons**：アップロード用の署名付き URL の有効期限内に、検査を通ったファイルを同じ key へ上書きされる。
  検査の処理が metadata を書き換えるときも、同じ競合が起きる。

### 選択肢6: S3 以外の保存先

- **Description**：データベースの large object、S3 互換のセルフホストのストレージ、ほかのクラウドのストレージ。
- **Pros**：ローカルで動かしやすい。
- **Cons**：配信が AWS に決まっている（ADR-148）ので、署名付き URL、完了イベント、CloudFront の OAC が一つの基盤で揃う S3 を超える利点がない。
  数 KB の小さなファイルを Base64 で JSON に含める方式は、`file-transfer.md` が別に残す。

## References

- [ファイルのアップロードとダウンロード](../web-api/file-transfer.md)
- [ファイルのdropzone](../frontend/file-dropzone.md)
- [ADR-014: SPA とバックエンドを同一オリジンで公開する](ADR-014-use-same-origin-spa-security-boundary.md)
- [ADR-066: CSRF の Cookie を __Host- の名前にし、SameSite=Lax を付ける](ADR-066-harden-csrf-cookie-with-host-prefix.md)
- [ADR-132: 配信するセキュリティヘッダーに CORP と COOP を足し、HSTS を ADR-014 に揃える](ADR-132-add-corp-and-coop-to-delivered-security-headers.md)
- [ADR-136: 更新系の要求の Origin と Sec-Fetch-Site を CSRF のトークンの前に確かめる](ADR-136-reject-cross-origin-updates-by-origin-and-fetch-metadata.md)
- [ADR-148: フロントエンドを S3 と CloudFront で配信し、配信の約束を一つのパッケージから Vite と CDK へ渡す](ADR-148-deliver-frontend-with-s3-and-cloudfront.md)
- [MDN: Cross-Origin-Resource-Policy](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cross-Origin-Resource-Policy)
- [MDN: CSP sandbox](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/sandbox)
- [AWS: Response headers policies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/understanding-response-headers-policies.html)
- [Public Suffix List](https://publicsuffix.org/list/)

---
type: ADR
title: 'ADR-148: フロントエンドを S3 と CloudFront で配信し、配信の約束を一つのモジュールから Vite と CDK へ渡す'
description: 本番と検証環境のフロントエンドを S3 と CloudFront で配信し、ヘッダ、振り分けるパス、資格情報を消す転送を一つのモジュールに置いて Vite と AWS CDK が読み、ずれを HTTP の応答で確かめる決定。CloudFront の各機能に何を担わせるかと、本番で振り分けないパスも含む。
tags: [adr, frontend, delivery, security, aws, cloudfront]
---

# ADR-148: フロントエンドを S3 と CloudFront で配信し、配信の約束を一つのモジュールから Vite と CDK へ渡す

## Status

Proposed

## Date

2026-12-03

## Context

本番の配信は S3 と CloudFront に決まった（[#869](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/869)）。
`infrastructure/` はまだ空で、CloudFront の設定はない。
フロントエンドは本番でコンテナにしないので、E2E でもフロントエンドをコンテナにしない（[#867](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/867)）。

E2E と DAST は、`vp preview --mode test` が配る `dist` に対して走る。
preview は `vite.config.ts` の `securityHeaders` と `server.proxy` を使い、本番の配信点の見本になっている。
CloudFront の設定はこれとは別に書くので、次のずれが起きても、今はどの検査も落ちない。

- ヘッダの値（CSP、COOP、Referrer-Policy、Permissions-Policy など）が食い違う。
- 未知のパスに `index.html` を返す規則と、バックエンドへ振り分けるパスの境界が食い違う。
- `/collect` と `/csp-report` の転送で、`Cookie`、`Authorization`、`Proxy-Authorization` を消す処理が CloudFront に入らない（[ADR-068](ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。

振り分けるパスの一覧は、今すでに三か所にある。
`vite.config.ts` の proxy の正規表現と、それを固定する `frontend/apps/web/vite-config.test.ts` の `proxyPath` と、`docker/zap/active.yaml` の `alertFilter` の `url` である。
CloudFront を手で書けば四か所目になる。

今の proxy は `/error`、`/actuator`、`/v3/api-docs`、`/swagger-ui` もバックエンドへ転送する。
preview は `preview.proxy` を指定しないと `server.proxy` を引き継ぐので、E2E と DAST の見本もこれらを転送する。
一方、[ADR-061](ADR-061-allow-only-health-probes-unauthenticated.md) は本番の公開 origin が `/actuator/**` を振り分けないと決めた。
Swagger UI と OpenAPI の JSON は本番で `SPRINGDOC_ENABLED=false` により無効で、契約の正本はコミットした `openapi/openapi.yaml` である。
`/error` はサーブレットコンテナが内部で転送する先で、ブラウザがこの URL を開く経路はない。
ALB と ECS の healthcheck、`task e2e` と `task scan-dast` の起動待ちは、どれもバックエンドを直接呼ぶ。

`vite preview` は、Vite が本番のサーバーとして想定しない静的サーバーで、CloudFront の挙動を再現しない。
nginx や LocalStack で CloudFront を真似ても、CloudFront とは別の実装なので、ずれは防げない。

CloudFront には、設計を縛る次の性質がある。

- behavior の path pattern は glob で、正規表現を使えない。`/login` と `/login/*` は別の pattern になる。
- custom error response は distribution の全体に効く。S3 の 403 と 404 を `index.html` に置き換えると、バックエンドの 404 も置き換わる。
- CloudFront Function は応答の本文を書き換えられず、import も使えない。本番の CSP に要求ごとの nonce は入れられない（[ADR-030](ADR-030-allow-base-ui-inline-style-elements.md) が同じ前提で判断した）。
- origin request policy に入れない Cookie と header は、オリジンへ届かない。
- Response Headers Policy の CSP の値には、約 1,783 文字の上限が報告されている。今の CSP は約 400 文字である。

[ADR-136](ADR-136-reject-cross-origin-updates-by-origin-and-fetch-metadata.md) は、公開のホストを `Host` のままバックエンドへ届けることを配信の前提にした。
[ADR-014](ADR-014-use-same-origin-spa-security-boundary.md) は、SPA の HTML のヘッダを配信点が正本として付け、同じヘッダを複数の層から重複して付けないと決めた。

## Decision

### 配信の構成

本番と検証環境のフロントエンドを、非公開の S3 バケットと CloudFront の一つの distribution で配信する。
S3 には Origin Access Control で CloudFront からだけ読ませ、S3 の静的 website hosting は使わない。
同じ distribution がバックエンドとブラウザのテレメトリの受け口へも振り分け、同一オリジンを保つ（ADR-014）。
CloudFront の定義は AWS CDK（TypeScript）で書き、`infrastructure/` に置く。

### 配信の約束を一つのモジュールに置く

配信点が満たす値を、`frontend/apps/web` の一つの TypeScript のモジュールに置く。
このモジュールを**配信の約束**と呼び、次を持つ。

- SPA の HTML に付けるヘッダ。IdP のオリジンとテレメトリの有無を引数に取る関数にする。
- HTTPS の配信点だけが付けるヘッダ（`Strict-Transport-Security: max-age=31536000`）。
- 本番でバックエンドへ振り分けるパスの prefix の一覧。
- 完全一致でテレメトリの受け口へ振り分け、資格情報の header を消すパスの一覧。
- 開発サーバーだけが振り分けるパスの prefix の一覧。
- `index.html` と hash 付きのファイルの `Cache-Control`。

パスは正規表現ではなく prefix の一覧で持つ。
Vite の proxy の正規表現と CloudFront の path pattern の両方を、この一覧から組み立てる。
`vite.config.ts` と CDK のコードはこのモジュールを import し、値を書き写さない。
モジュールは Vite と Node.js の API に依存しない。

### 本番で振り分けるパス

本番と検証環境で振り分けるパスは次のとおりとし、二つの環境で変えない。

| パス                                                          | 振り分け先                                  |
| ------------------------------------------------------------- | ------------------------------------------- |
| `/api`、`/oauth2`、`/login`、`/logout` と、それぞれの下のパス | バックエンド（ALB）                         |
| `/collect`、`/csp-report`（完全一致）                         | 受信専用の Collector（ADR-068 の gateway）  |
| それ以外                                                      | S3。ファイルの無い画面のパスは `index.html` |

`/actuator`、`/v3/api-docs`、`/swagger-ui`、`/error` は振り分けない。
ブラウザがこれらを開くと `index.html` が返り、SPA の画面が表示される。
Vite の開発サーバーはこれらも振り分ける。
preview は `preview.proxy` に本番と同じパスだけを渡し、E2E と DAST が本番と同じ範囲を見るようにする。

### CloudFront の各機能に担わせること

| 規則                                         | 担う機能                                                                                                                                                               |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SPA の HTML のヘッダと HSTS                  | Response Headers Policy。S3 の behavior にだけ付け、バックエンドの behavior には付けない                                                                               |
| 未知の画面のパスに `index.html` を返す       | 既定の behavior（S3）の viewer request の CloudFront Function が URI を `/index.html` に書き換える                                                                     |
| バックエンドへの振り分け                     | prefix ごとに `/<prefix>` と `/<prefix>/*` の二つの behavior。cache は無効にし、origin request policy は全ての viewer の header、Cookie、query を渡す（`Host` を保つ） |
| テレメトリの受け口へ振り分け、資格情報を消す | `/collect` と `/csp-report` の behavior。origin request policy に Cookie と資格情報の header を含めない                                                                |
| `Cache-Control`                              | デプロイで S3 に置くときのオブジェクトのメタデータ                                                                                                                     |

custom error response で S3 の 403 と 404 を `index.html` に置き換えない。
ヘッダを付けるのに Lambda@Edge を使わない。

### ずれを確かめる検査

外から観測できる規則は、実際の HTTP の応答を配信の約束と比べる一つの検査で確かめる。
この検査を、CI では preview に、デプロイの後には検証環境の CloudFront に向けて流す。
確かめるのは次のとおりである。

- 代表のパスのヘッダと `Cache-Control` の値。
- `/login-failed` と `/session-expired` が `index.html` を返す。
- `/login/x` と `/api/missing` がバックエンドの応答を返す。未認証の `/api/missing` は 401 の Problem Details で、`index.html` に置き換わらない。
- `/actuator/health/readiness` と `/swagger-ui/index.html` が `index.html` を返す。

HSTS と CSP の報告は HTTPS でしか働かないので、検証環境でだけ確かめる。
外から観測できない規則は CDK の assertions のテストで確かめる。
テレメトリの behavior の origin request policy に Cookie と資格情報の header が無いこと、Response Headers Policy がバックエンドの behavior に無いこと、custom error response が無いことである。
CloudFront Function の書き換えの条件は、単体テストで境界のパスを確かめる。

## Consequences

### Positive

- ヘッダの値と振り分けるパスの持ち主が一つになり、Vite と CloudFront で書き写す箇所がなくなる。
- 配信の約束から外れた応答を、preview では Pull Request ごとに、CloudFront ではデプロイのたびに検査が落として知らせる。
- 本番の公開の範囲が、ブラウザが使うパスだけになる。springdoc を誤って有効にしても、外から届かない。
- E2E と DAST が見る preview の振り分けが、本番と同じになる。

### Negative

- CDK のアプリがフロントエンドのワークスペースの一つのファイルに依存する。配信の約束は Vite と Node.js の API を import できない。
- CloudFront Function は import を使えないので、配信の約束の値を synth の時にコードへ埋め込む生成の手順が要る。
- CloudFront の検査はデプロイの後に流れ、Pull Request の時点では落ちない。Pull Request の時点で落とせるのは、preview の検査と CDK の assertions だけである。
- `Host` を保ってバックエンドへ渡すので、ALB は公開のドメインの名前で TLS を受ける必要がある。
- preview と DAST から Swagger UI を開けなくなる。開発者は `vp dev` で開く。

### Neutral

- Vite の SPA の fallback は、拡張子ではなく method と `Accept` で `index.html` を返すかを決める。2026-12-03 に preview で測ると、存在しない `/assets/missing.js` に `Accept: */*` で要求すると `index.html` の 200 が返り、`Accept: application/javascript` では 404 が返った。CloudFront Function を拡張子の有無で書き換えると、この境界で preview と CloudFront が食い違う。検査を作るときに境界のパスを含め、CloudFront Function と同じ判定の middleware を preview に足して揃える。
- `docker/zap/active.yaml` の `alertFilter` の url に残る `error`、`actuator`、`v3/api-docs` は、preview がそれらを振り分けなくなった時点で外す。
- ALB を公開のオリジンにするか CloudFront の VPC オリジンにするかと、WAF でテレメトリの受け口のサイズとレートを制限する方法（ADR-068）は、CDK の定義を書くときに決める。
- source map の保存先は [#185](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/185) で決める。
- 実装は、配信の約束と preview の振り分け、preview に向けた検査、CDK の定義と検証環境に向けた検査の順に、別の Pull Request で入れる。

## Alternatives Considered

### 選択肢1: CloudFront の設定を正本にし、デプロイした設定を Vite の設定と比べる

- **Description**：`aws cloudfront get-response-headers-policy` などでデプロイ済みの設定を読み、`vite.config.ts` の値と比べる。
- **Pros**：実際に動いている設定を見られる。
- **Cons**：値の持ち主が CloudFront と Vite の二つに残る。比べるのに AWS の資格情報が要り、Pull Request ごとには流せない。

### 選択肢2: CloudFront を真似るコンテナを E2E で立てる

- **Description**：nginx か LocalStack で CloudFront の振り分けとヘッダを再現し、E2E をそれに向ける。
- **Pros**：ローカルで本番に近い構成を見られる。
- **Cons**：CloudFront とは別の実装なので、合っているように見えても CloudFront とのずれを防げない。#867 の、フロントエンドをコンテナにしない方針とも合わない。

### 選択肢3: custom error response で 403 と 404 を index.html に置き換える

- **Description**：S3 が返す 403 と 404 を、distribution の custom error response で `index.html` の 200 に置き換える。
- **Pros**：CloudFront Function が要らず、設定が少ない。
- **Cons**：distribution の全体に効くので、バックエンドの 404 も `index.html` になる。存在しない `/assets/x.js` も HTML の 200 で返る。

### 選択肢4: Lambda@Edge でヘッダを付け、要求ごとの nonce を入れる

- **Description**：origin response の Lambda@Edge で HTML を書き換え、ヘッダと CSP の nonce を付ける。
- **Pros**：`script-src` を nonce で絞れる。
- **Cons**：Response Headers Policy で足りるヘッダのために、実行の費用と遅延が増える。ADR-030 は静的な配信の cache を保つため nonce を使わないと決めた。

### 選択肢5: 検証環境でだけ Swagger UI と OpenAPI の JSON を振り分ける

- **Description**：検証環境の distribution にだけ `/swagger-ui` と `/v3/api-docs` の behavior を足す。
- **Pros**：検証環境で API の文書を開ける。
- **Cons**：検証環境の配信が本番と違い、検証環境で確かめた振り分けが本番の保証にならない。契約の正本はコミットした `openapi/openapi.yaml` で、`task api-docs` が HTML を作る。

### 選択肢6: Terraform で CloudFront を定義する

- **Description**：CloudFront を Terraform で書き、配信の約束を JSON に書き出して `jsondecode` で読む。
- **Pros**：Terraform に慣れた組織で扱いやすい。
- **Cons**：配信の約束から JSON を書き出す手順が一つ増え、書き出し忘れが新しいずれになる。CDK なら TypeScript のまま import できる。

## References

- [#869 frontend の配信点（S3 と CloudFront）を決め、vite preview との設定のずれを検査する](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/869)
- [Vite: Why is it not recommended to use `vite preview` in production?](https://github.com/vitejs/vite/discussions/2834)
- [Vite: Preview Options](https://vite.dev/config/preview-options)
- [Amazon CloudFront: Understand response headers policies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/understanding-response-headers-policies.html)
- [Amazon CloudFront: Control origin requests with a policy](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/controlling-origin-requests.html)
- [Amazon CloudFront: Test functions](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/test-function.html)
- [AWS re:Post: CloudFront CSP headers limited to 1784 characters](https://repost.aws/questions/QU7G3RKAB2RJmWZ8ev3--WJw/cloudfront-csp-headers-limited-to-1784-characters)
- [OWASP HTTP Headers Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html)
- [OWASP API Security Top 10 2023](https://owasp.org/API-Security/editions/2023/en/0x11-t10/)

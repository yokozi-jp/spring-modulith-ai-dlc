---
type: ADR
title: 'ADR-148: フロントエンドを S3 と CloudFront で配信し、配信の約束を一つのパッケージから Vite と CDK へ渡す'
description: 本番と検証環境のフロントエンドを S3 と CloudFront で配信し、ヘッダ、振り分けるパス、index.html を返す条件を一つのパッケージに置いて Vite と AWS CDK が読み、ずれを HTTP の応答で確かめる決定。CloudFront の各機能に担わせることと、公開の入口で振り分けないパスも含む。
tags: [adr, frontend, delivery, security, aws, cloudfront]
---

# ADR-148: フロントエンドを S3 と CloudFront で配信し、配信の約束を一つのパッケージから Vite と CDK へ渡す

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

振り分けるパスの一覧は、今すでに四か所にある。
`vite.config.ts` の proxy の正規表現、それを固定する `frontend/apps/web/vite-config.test.ts` の `proxyPath`、`docker/zap/active.yaml` と `docker/zap/passive.yaml` の `alertFilter` の `url` である。
CloudFront を手で書けば五か所目になる。

今の proxy は `/error`、`/actuator`、`/v3/api-docs`、`/swagger-ui` もバックエンドへ転送する。
preview は `preview.proxy` を指定しないと `server.proxy` を引き継ぐので、E2E と DAST の見本もこれらを転送する。
これらを公開の入口で振り分ける理由は、どれにもない。

- [ADR-061](ADR-061-allow-only-health-probes-unauthenticated.md) は、本番の公開 origin が `/actuator/**` を振り分けないと決めた。ALB と ECS の healthcheck、`task e2e` と `task scan-dast` の起動待ちは、バックエンドを直接呼ぶ。
- Swagger UI と OpenAPI の JSON は、本番で `SPRINGDOC_ENABLED=false` により無効にする前提である（`SecurityConfig`）。契約の正本はコミットした `openapi/openapi.yaml` で、`task api-docs` が HTML を作る。
- `/error` はサーブレットコンテナが内部で転送する先である。ブラウザへの失敗の redirect は `/login-failed` へ向かい、ブラウザが `/error` を開く経路はない。

例外として、`.agents/skills/verify-demo/scripts/stack.sh` は preview を通して `/actuator/health/readiness` を呼び、バックエンドの起動を待つ。
[ADR-014](ADR-014-use-same-origin-spa-security-boundary.md) は、入口が `/error` を振り分けると書いている。

`vite preview` は、Vite が本番のサーバーとして想定しない静的サーバーで、CloudFront の挙動を再現しない。
nginx や LocalStack で CloudFront を真似ても、CloudFront とは別の実装なので、ずれは防げない。

preview の SPA の fallback は、拡張子ではなく method と `Accept` で `index.html` を返すかを決める。
2026-12-03 に preview で測ると、存在しない `/assets/missing.js` に `Accept: */*` で要求すると `index.html` の 200 が返った。
`Accept: application/javascript` では 404 が返った。
preview は `dist` のすべてのファイルに `Cache-Control: no-cache` を付けるので、`index.html` と hash 付きのファイルの違いを再現しない。

実装で、次の二つが分かった。
Vite の proxy の key は query を含む URL に照合されるので、`/login?error` のような query の付いた要求がバックエンドへ届かず、画面になる（main の key も同じ）。
tsconfig は、同じパッケージのテストと `vite.config.ts` が Node.js の型を引き込むので、Node.js のグローバルを型エラーにできない。
Decision の該当の記述は、この二つに合わせて書き直した。

CloudFront には、設計を縛る次の性質がある。

- behavior の path pattern は glob で、正規表現を使えない。`/login` と `/login/*` は別の pattern で、`*` は `/` も含めて一致する。
- custom error response は distribution の全体に効く。S3 の 403 と 404 を `index.html` に置き換えると、バックエンドの 404 も置き換わる。
- CloudFront Function は応答の本文を書き換えられず、自前のモジュールを import できない。本番の CSP に要求ごとの nonce は入れられない（[ADR-030](ADR-030-allow-base-ui-inline-style-elements.md) が同じ前提で判断した）。
- origin request policy に入れない Cookie はオリジンへ届かない。一方、`Authorization` は POST では policy に関係なくオリジンへ届く。`Proxy-Authorization` と `X-Forwarded-Proto` は常に消える。
- `Forwarded`、`X-Forwarded-Host`、`X-Forwarded-Port`、`X-Forwarded-Prefix` は、全ての viewer の header を渡す policy では消えずにオリジンへ届く。
- Response Headers Policy の CSP の値の上限は、既定で 1,783 文字である。今の CSP は約 400 文字である。

[ADR-136](ADR-136-reject-cross-origin-updates-by-origin-and-fetch-metadata.md) は、公開のホストを `Host` のまま、`X-Forwarded-Proto` を `https` のままバックエンドへ届けることを配信の前提にした。
ALB は `X-Forwarded-Proto` を自分の listener の protocol で付けるので、CloudFront から ALB への hop が HTTP だと、正規の更新系の要求が 403 になる。
[ADR-014](ADR-014-use-same-origin-spa-security-boundary.md) は、SPA の HTML のヘッダを配信点が正本として付け、同じヘッダを複数の層から重複して付けないと決めた。

## Decision

### 配信の構成

本番と検証環境のフロントエンドを、非公開の S3 バケットと CloudFront の一つの distribution で配信する。
S3 には Origin Access Control で CloudFront からだけ読ませ、S3 の静的 website hosting は使わない。
同じ distribution がバックエンドとブラウザのテレメトリの受け口へも振り分け、同一オリジンを保つ（ADR-014）。

ALB はインターネットに公開せず、CloudFront の VPC オリジンにする。
CloudFront から ALB へは HTTPS で送り、ALB は公開のドメインの証明書で TLS を受ける。
ALB の HTTPS の listener は 443 にする。バックエンドは ALB が付ける `X-Forwarded-Port` を公開の port とみなすためである（ADR-136）。

CloudFront と S3 の定義は AWS CDK（TypeScript）で書き、`infrastructure/` に置く。
`infrastructure/` は `frontend/pnpm-workspace.yaml` の `../infrastructure` として workspace のメンバーにし、配信の約束を `workspace:*` の依存として import する。
workspace の外の lint 設定は読まないので、整形、型、既定の lint だけを `infrastructure/` 自身の設定で検査する。
この ADR は、ALB、ECS、WAF の IaC の道具を決めない。

### 配信の約束を一つのパッケージに置く

配信点が満たす値と規則を、`frontend/packages/` の一つのパッケージに置く。
このパッケージを**配信の約束**と呼び、次を持つ。

- SPA の HTML に付けるヘッダと、HTTPS の配信点だけが付けるヘッダ（`Strict-Transport-Security: max-age=31536000`）。環境で変わる値（IdP のオリジンとテレメトリの有無）は引数で受け取り、CDK、preview の検査、検証環境の検査がそれぞれの環境の値で期待値を作る。
- バックエンドへ振り分けるパスの prefix の一覧。
- 完全一致でテレメトリの受け口へ振り分け、資格情報の header を消すパスの一覧。
- `index.html` を返すかを決める関数。GET か HEAD で、パスの最後の segment に `.` を含まないときに `index.html` を返す。
- `index.html` と hash 付きのファイルの `Cache-Control`。

パスは正規表現ではなく prefix の一覧で持ち、Vite の proxy の正規表現と CloudFront の path pattern を、この一覧から組み立てる。
正規表現と path pattern の書式は、それを使う側が持つ。
配信の約束は書式に依存しない。
Vite の proxy の正規表現は、CloudFront の path pattern と同じく query を無視して照合する。
`vite.config.ts`、CDK のコード、検査はこのパッケージを import し、値を書き写さない。
パッケージは Vite と Node.js の API に依存しない。
依存しないことは、lint で止める。
tsconfig は DOM を止めるだけである。テストと `vite.config.ts` が Node.js の型を引き込むためである。
`index.html` を返す関数は、CloudFront Function と preview の middleware が同じものを使う。CloudFront Function は自前のモジュールを import できないので、synth の時にこの関数をコードへ埋め込む。

TypeScript を import できない写しは、配信の約束と比べる検査で揃える。
ZAP の `alertFilter` の `url` は、ZAP の evidence と CSP を既に比べている `vite-config.test.ts` で、配信の約束から組み立てた値と比べる。
バックエンドが API の応答に付ける HSTS（ADR-132）は配信点のヘッダではないので、配信の約束に入れない。

### 公開の入口で振り分けるパス

開発サーバー、preview、検証環境、本番は、同じパスを振り分ける。

| パス                                                          | 振り分け先                                 |
| ------------------------------------------------------------- | ------------------------------------------ |
| `/api`、`/oauth2`、`/login`、`/logout` と、それぞれの下のパス | バックエンド（ALB）                        |
| `/collect`、`/csp-report`（完全一致）                         | 受信専用の Collector（ADR-068 の gateway） |
| それ以外                                                      | S3                                         |

`/actuator`、`/v3/api-docs`、`/swagger-ui`、`/error` は、開発サーバーでも振り分けない。
開発者は Swagger UI をバックエンドの port で直接開く。
Keycloak の redirect URI は開発サーバーのオリジンだけを許すので、ログインは開発サーバーで済ませる。
この ADR は ADR-014 の Decision のうち、入口と Vite の proxy が `/error` を振り分けることと、`/logout` を完全一致だけで振り分けることを改める。

### CloudFront の各機能に担わせること

| 規則                                         | 担う機能                                                                                                                                                                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SPA の HTML のヘッダと HSTS                  | Response Headers Policy。S3 の behavior にだけ付け、バックエンドの behavior には付けない                                                                                                                                                          |
| `index.html` を返す                          | 既定の behavior（S3）の viewer request の CloudFront Function。配信の約束の関数が真なら URI を `/index.html` に書き換える                                                                                                                         |
| バックエンドへの振り分け                     | prefix ごとに `/<prefix>` と `/<prefix>/*` の二つの behavior。cache を無効にする。origin request policy は Cookie、query、`Host` を含む viewer の header を渡し、`Forwarded`、`X-Forwarded-Host`、`X-Forwarded-Port`、`X-Forwarded-Prefix` を除く |
| テレメトリの受け口へ振り分け、資格情報を消す | `/collect` と `/csp-report` の behavior。cache policy は cache を無効にし、cache policy と origin request policy に Cookie を含めず、viewer request の CloudFront Function が `Authorization` を消す                                              |
| `Cache-Control`                              | デプロイで S3 に置くときのオブジェクトのメタデータ                                                                                                                                                                                                |

custom error response で S3 の 403 と 404 を `index.html` に置き換えない。
`index.html` を返さないパスに S3 のファイルが無いときは、S3 の 4xx がそのまま返る。
ヘッダを付けるのに Lambda@Edge を使わない。

### ずれを確かめる検査

外から観測できる規則は、実際の HTTP の応答を配信の約束と比べる一つの検査で確かめる。
この検査を、CI では preview に、デプロイの後には検証環境の CloudFront に向けて流す。
検査は、ヘッダ、画面のパスの `index.html`、バックエンドのパスの応答、振り分けないパスの `index.html`、拡張子の付いた存在しないファイルの 4xx を、境界のパスで確かめる。

preview で確かめられない規則は、検証環境でだけ確かめる。
HSTS と CSP の報告は HTTPS でしか働かず、`Cache-Control` は preview が再現しないためである。
外から観測できない規則は、CDK の assertions のテストで確かめる。
テレメトリの behavior の cache policy と origin request policy の Cookie の扱いと `Authorization` を消す関数、バックエンドの behavior の origin request policy、Response Headers Policy を付ける behavior、custom error response が無いことである。
`index.html` を返す関数は、単体テストで境界のパスを確かめる。

## Consequences

### Positive

- ヘッダの値、振り分けるパス、`index.html` を返す条件の持ち主が一つになる。Vite と CloudFront は値を書き写さず、ZAP の写しは検査が揃える。
- 配信の約束から外れた応答を、preview では Pull Request ごとに、CloudFront ではデプロイのたびに検査が落として知らせる。
- 公開の範囲が、ブラウザが使うパスだけになる。ALB を公開しないので、springdoc を誤って有効にしても、外から届かない。
- 開発サーバー、E2E、DAST の振り分けが、本番と同じになる。

### Negative

- `infrastructure/` が frontend の workspace に入るので、`aws-cdk-lib` が frontend の lockfile と CI の install に加わる。
- `infrastructure/` には、アプリ向けの厳しい lint の規則を当てない。aws-cdk-lib の型が `exactOptionalPropertyTypes` に合わないため、その tsconfig の設定も外す。
- `index.html` を返す関数を CloudFront Function へ埋め込む生成の手順が要る。
- CloudFront の検査はデプロイの後に流れ、Pull Request の時点では落ちない。Pull Request の時点で落とせるのは、preview の検査、CDK の assertions、関数の単体テストである。
- preview に、配信の約束の関数で `index.html` を返すかを決める middleware が要る。
- 開発サーバーから Swagger UI を開けなくなる。
- ALB が公開のドメインの証明書を持ち、VPC オリジンの設定が要る。

### Neutral

- preview が `/actuator` を振り分けなくなると、preview 経由の readiness は `index.html` の 200 で通り、バックエンドが止まっていても起動を待ち終える。
  そのため、バックエンドの起動はバックエンドの port の readiness で待ち、preview の proxy の確認は未認証の `/api/missing` の 401 で行う。
- WAF でテレメトリの受け口のサイズとレートを制限する方法（ADR-068）は、CDK の定義を書くときに決める。
- source map の保存先は [#185](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/185) で決める。
- 検証環境へデプロイする手順がまだ無いので、CloudFront の応答を確かめる検査は、手順ができてから足す。それまでは、CDK の assertions が、配信の約束と CloudFront の定義のずれを Pull Request の時点で落とす。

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

### 選択肢5: 開発サーバーと検証環境でだけ Swagger UI と OpenAPI の JSON を振り分ける

- **Description**：開発サーバーの proxy と検証環境の distribution にだけ、`/swagger-ui` と `/v3/api-docs` を足す。
- **Pros**：配信のオリジンのまま API の文書を開ける。
- **Cons**：振り分けるパスの一覧が環境ごとに二つになり、検証環境で確かめた振り分けが本番の保証にならない。契約の正本はコミットした `openapi/openapi.yaml` で、バックエンドの port でも開ける。

### 選択肢6: ALB を公開し、CloudFront のオリジンにする

- **Description**：インターネットに公開した ALB を CloudFront のカスタムオリジンにする。
- **Pros**：VPC オリジンの設定が要らない。
- **Cons**：公開のホストを付けて ALB を直接呼べば、CloudFront が振り分けないパスにも届く。CloudFront の prefix list と秘密の header で絞る方法もあるが、守りの設定が二つ増える。

### 選択肢7: Terraform で CloudFront を定義する

- **Description**：CloudFront を Terraform で書き、配信の約束を JSON に書き出して `jsondecode` で読む。
- **Pros**：Terraform に慣れた組織で扱いやすい。
- **Cons**：配信の約束から JSON を書き出す手順が一つ増え、書き出し忘れが新しいずれになる。`index.html` を返す関数は JSON にできない。CDK なら TypeScript のまま import できる。

## References

- [#869 frontend の配信点（S3 と CloudFront）を決め、vite preview との設定のずれを検査する](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/869)
- [Vite: Why is it not recommended to use `vite preview` in production?](https://github.com/vitejs/vite/discussions/2834)
- [Vite: Preview Options](https://vite.dev/config/preview-options)
- [Amazon CloudFront: Understand response headers policies](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/understanding-response-headers-policies.html)
- [Amazon CloudFront: Control origin requests with a policy](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/controlling-origin-requests.html)
- [Amazon CloudFront: Request and response behavior for custom origins](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/RequestAndResponseBehaviorCustomOrigin.html)
- [Amazon CloudFront: Quotas](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html)
- [Amazon CloudFront: Test functions](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/test-function.html)
- [OWASP HTTP Headers Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html)
- [OWASP API Security Top 10 2023](https://owasp.org/API-Security/editions/2023/en/0x11-t10/)

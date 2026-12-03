---
type: Convention
title: フロントエンドのビルドと配信
description: レンダリング方式とrouting mode、配信の基盤、配信点が満たす条件、静的ファイルのブラウザcache、minifyとsource mapの扱いを定める規約。配信点のheader、振り分け、cacheを設定するとき、build設定を変えるときに読む。
tags: [convention, frontend, build, delivery, cache, future-arch-guidelines]
---

# フロントエンドのビルドと配信

フロントエンドはCSRのSPAとしてbuildし、ブラウザのhistory APIでroutingする。
本番と検証環境はS3とCloudFrontで配信する（[ADR-148](../adr/ADR-148-deliver-frontend-with-s3-and-cloudfront.md)）。
配信点は未知の画面pathに `index.html` を返し、任意のresponse headerを付けられる方式にする。
本番と検証環境のbuildはminifyし、source mapを公開しない。

## レンダリングとrouting

- 画面はCSR（Client Side Rendering）で描画し、SPAとして配信する（[ADR-014](../adr/ADR-014-use-same-origin-spa-security-boundary.md)）。
- SEOや初期表示の速度が強く求められる公開ページが必要になった場合は、SSR、SSG、それらとCSRの併用を、開発と運用のコストと併せてADRで判断する。
- routingはTanStack Routerのbrowser historyを使い、hash routingを使わない。

## 配信点の条件

- 配信点がバックエンドへ振り分けるpathは、`/api`、`/oauth2`、`/login`、`/logout` と、それぞれの下のpathである。
  pathのsegmentの境界で一致させる（`/login` と `/login/**` であり、`/login*` ではない）。
  queryは無視して一致させる（`/login?error` はバックエンドへ振り分ける）。
- 配信点は `/actuator`、`/v3/api-docs`、`/swagger-ui`、`/error` を、どの環境でもバックエンドへ振り分けない（[ADR-061](../adr/ADR-061-allow-only-health-probes-unauthenticated.md)、ADR-148）。
  Swagger UIは、バックエンドのportで直接開く。
- 配信点は、バックエンドとテレメトリの受け口へ振り分けないpathのうち、GETかHEADで、最後のsegmentに`.`を含まないものに `index.html` を返す。
  `/login-failed` と `/session-expired` はSPAの画面なので、`index.html` を返す。
  `.`を含むpathはファイルの要求なので、無ければ4xxのままにする。
  要求の`Accept`には依存しない。
- バックエンドのpathの404を `index.html` で置き換えない。
- 配信点は、ADR-014が定めるsecurity headerを付けられる方式にする。
- SPAのHTMLに`Cross-Origin-Opener-Policy: same-origin`を付ける（[ADR-132](../adr/ADR-132-add-corp-and-coop-to-delivered-security-headers.md)）。
- CSPの`form-action`にIdPのoriginを加える。
  ログアウトのフォーム送信がIdPへredirectされ、ブラウザがredirect先にもform-actionを適用するためである。
- ブラウザのテレメトリを有効にする環境でだけ、CSPの最後に `report-to csp-endpoint` を置き、`Reporting-Endpoints: csp-endpoint="/csp-report"` を付ける（[可観測性データの規約](../observability/conventions.md#発生源で渡さない値)）。
  Viteの開発サーバーとpreviewは、起動したmodeの `FRONTEND_OTEL_ENABLED` で二つのheaderを切り替える。
- 配信点は `/collect` と `/csp-report` を、完全一致でブラウザのテレメトリの受け口へ振り分ける。
  振り分けがなくても報告の送信が失敗するだけで、画面には影響しない。
- 配信点は `/csp-report` と `/collect` を転送するときに、`Cookie`、`Authorization`、`Proxy-Authorization` のheaderを消す。
  Reporting APIは同一オリジンの報告にCookieを付けて送るが、受け口のCollectorは認証に使わないためである（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。
  開発ではViteのproxyが同じheaderを消す。
- ChromiumはHTTPSの配信でだけ報告を送り、HTTPの `localhost` では送らない。
- 新旧の静的ファイルを並べて置き、切り替えられる方式にする。
- HTTPSとresponse headerを扱えない静的website hostingの機能だけで配信しない。

## 配信の約束

ヘッダの値、バックエンドへ振り分けるpathの一覧、`index.html` を返す条件は、`frontend/packages/delivery`（`@frontend/delivery`）に置く（[ADR-148](../adr/ADR-148-deliver-frontend-with-s3-and-cloudfront.md)）。
このpackageを配信の約束と呼ぶ。
Viteの設定、E2Eの検査、`infrastructure/`のCDKが配信の約束を読み、値を書き写さない。
配信の約束は、Vite、Node.js、ブラウザのAPIに依存しない。
`tsconfig.json`は`lib`から`DOM`を外し、ルートの`vite.config.ts`のlintが`vite`と`vitest`のimport、`process`と`Buffer`と`fetch`を止める（[Lintの設定](lint-config.md)）。

配信の約束を直接読めないZAPの`alertFilter`のurlは、`vite-config.test.ts`が配信の約束と比べる。

## CloudFrontで満たす方法

配信点の条件を、CloudFrontでは次の機能で満たす（ADR-148）。
定義は`infrastructure/`の`DeliveryStack`にある。

| 条件                                      | 機能                                                                                                                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SPAのHTMLのsecurity headerとHSTS          | Response Headers Policy。CloudFrontが拒むCSPなどのsecurity headerは`securityHeadersBehavior`に置く。S3のbehaviorにだけ付け、バックエンドのbehaviorには付けない                                   |
| `index.html`を返す                        | 既定のbehavior（S3）のviewer requestのCloudFront Function。配信の約束の`servesIndexHtml`の本文を埋め込む                                                                                         |
| バックエンドへの振り分け                  | `/<prefix>`と`/<prefix>/*`の二つのbehavior。cacheを無効にし、origin request policyで`Host`、Cookie、queryを渡し、`Forwarded`、`X-Forwarded-Host`、`X-Forwarded-Port`、`X-Forwarded-Prefix`を除く |
| `/collect`と`/csp-report`の資格情報を消す | 二つのbehavior。cacheを無効にし、Cookieとheaderを渡さず、viewer requestの関数で`Authorization`を消す（POSTではpolicyに関係なく届くため）                                                         |
| `Cache-Control`                           | デプロイでS3に置くときのオブジェクトのメタデータ                                                                                                                                                 |

- S3のバケットは非公開にし、Origin Access ControlでCloudFrontからだけ読ませる。
- ALBはインターネットに公開せず、CloudFrontのVPC originにする。
  CloudFrontからALBへはHTTPSの443で送る。
- custom error responseで、S3の403と404を`index.html`に置き換えない。
- `Host`を書き換えるorigin request policy（`AllViewerExceptHostHeader`など）をバックエンドのbehaviorに付けない（[ADR-136](../adr/ADR-136-reject-cross-origin-updates-by-origin-and-fetch-metadata.md)）。

## 配信点の検査

- `frontend/apps/web/vite-config.test.ts`は、起動したpreviewが、配信の約束どおりに画面のpath、バックエンドのpath、振り分けないpath、存在しないファイルへ応答することを確かめる。
- `frontend/apps/web/e2e/specs/delivery.spec.ts`は、`task e2e`で実際のpreviewとバックエンドに対し、同じ規則とヘッダの値をHTTPで確かめる。
- `infrastructure/src/delivery-stack.test.ts`は、CloudFrontの定義が配信の約束と上の機能の割り当てどおりであることを、CDKのassertionsで確かめる。
  ヘッダの値、behaviorのpathとorigin、cacheとorigin request policy、関数、Response Headers Policyを付けるbehavior、custom error responseが無いこと、S3が非公開であることを見る。
- `infrastructure/src/viewer-request-functions.test.ts`は、CloudFront Functionへ埋め込んだ関数を、組み込みのAPIだけの環境で単独に実行して確かめる。

## 静的ファイルのcache

- buildが出力するcontent hash付きのファイルは、長い `max-age` でブラウザにcacheさせる。
- `index.html` は `Cache-Control: no-cache` で毎回再検証させ、新しいbuildのファイル名を参照させる。

## minifyとsource map

- 本番と検証環境は `vp build` の本番buildでminifyし、検証環境のbuild設定を本番と同じにする。
- 本番と検証環境では、`build.sourcemap` を `true` にしない。
- 本番のbuild（`vp build`の既定のmode）は`build.sourcemap: "hidden"`でsource mapを生成し、配信物（`apps/web/dist`）の外のリポジトリ直下`build/frontend-sourcemaps/`へ出す。
  配信物には`.map`も、JavaScriptの`//# sourceMappingURL=`もない。
  `--mode test`のbuild（E2E）と開発サーバーはsource mapを作らない。
- 例外のstack frameの`/assets/<名前>.js`と行と列は、`build/frontend-sourcemaps/assets/<名前>.js.map`で元のソースの位置へ戻す。
  mapの`sources`は`apps/web/dist/assets`からの相対pathのままで、ソースの内容は`sourcesContent`に入っている。
- `task fe-sourcemap-check`（`task fe-test-build`が呼ぶ）が、これらを実際のbuildで確かめる。
  mapを配信物へ戻すか、`build.sourcemap`を`true`にすると失敗する。
- source mapをrelease単位で保存する非公開の場所は、本番の基盤ができてから決める（[#185](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/185)）。
- 開発用のデプロイ環境では、debugのためにsource mapを生成してよい。
- 閉域の社内システムで本番にsource mapを公開する場合は、セキュリティポリシーに照らしてADRで判断する。

## ローカル開発

ローカル開発ではVite proxyで同一originにし、CORSを使わない。
proxyの設定は[ADR-014](../adr/ADR-014-use-same-origin-spa-security-boundary.md)と[ADR-033](../adr/ADR-033-pin-vite-dev-origin-and-source-proxy-port.md)に従う。

## 出典

- フューチャー株式会社「Webフロントエンド設計ガイドライン」（[アーキテクチャ設計ガイドライン](https://future-architect.github.io/arch-guidelines/documents/forWebFrontend/web_frontend_guidelines.html)、commit `e309a6d`）、[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)
- このリポジトリの規約に合わせて抜粋、再構成、改変している。取り込みの方針は [ADR-040](../adr/ADR-040-import-future-architecture-guidelines.md) に従う。

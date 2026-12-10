---
type: Architecture
title: フロントエンドアーキテクチャ
description: 業務能力を最上位の変更単位にする軽量な Package by feature によるフロントエンドの構造を説明する。ディレクトリ構成、業務機能の境界と検査、依存方向、共有コードとテストの置き場所を決めるときに読む。
tags: [architecture, frontend, react]
---

# フロントエンドアーキテクチャ

業務能力を最上位の変更単位にし、`features/<business-feature>` に画面と利用者操作を置く。
実在しない責務のために空ディレクトリや共通層を先に作らない。
feature から別 feature のファイルを import せず、共通コードから feature へ依存しない。
この境界は Oxlint の `feature-boundaries/no-cross-feature-import` と `no-restricted-*` の override が検査する。

## 方針

フロントエンドは、業務能力を最上位の変更単位にする軽量な Package by feature を採用する。

バックエンドに対応する業務モジュールがある場合は同じ業務語彙を使うが、バックエンド内部の `domain`、`application`、`presentation`、`infrastructure` は複製しない。

画面とAPIがまだ少ない段階では、実在しない責務のために空ディレクトリや共通層を先に作らない。

URLとデータ取得の開始点にはTanStack Router、server stateにはTanStack Query、form stateにはTanStack Form、local UI stateにはReact Hooksを使う。

OpenAPIからOrvalでnative FetchのTanStack Query clientを生成し、手書きのendpoint、request型、response型との重複を避ける。

この方針は [ADR-032](../adr/ADR-032-organize-frontend-by-business-feature.md) で決定している。

## 現在の構成

`frontend/` は Vite+ の workspace のルートであり、アプリを `apps/<アプリ名>/` に、共有 package を `packages/<名前>/` に置く（[ADR-092](../adr/ADR-092-split-frontend-into-vite-plus-workspace.md)）。
今のアプリは `apps/web/`（package 名 `@frontend/web`）だけで、共有 package は `packages/api/`（`@frontend/api`）、`packages/delivery/`（`@frontend/delivery`）、`packages/ui/`（`@frontend/ui`）である。
リポジトリ直下の `infrastructure/`（`@infrastructure/delivery`）も、`pnpm-workspace.yaml` の `../infrastructure` で workspace のメンバーになる。
`infrastructure/` は CloudFront と S3 の CDK の定義で、`@frontend/delivery` だけを読む（[CloudFrontで満たす方法](build-and-delivery.md#cloudfrontで満たす方法)）。
`frontend/` の下にないので、ルートの lint 設定を読まない（[Lintの設定](lint-config.md#frontendの外のinfrastructure)）。
`aws-cdk-lib` の型が `exactOptionalPropertyTypes` に合わないので、`infrastructure/tsconfig.json` はその設定を `false` にする。
ルートは、workspace の定義（`pnpm-workspace.yaml`）、lockfile、TypeScript の共通設定（`tsconfig.base.json`）、Oxlint と Oxfmt の設定（`vite.config.ts` の `lint` と `fmt`）、Oxlint の JS plugin（`lint/`）、Knip の設定（`knip.json`）を持つ。
`apps/web/` は、build、開発サーバー、テストの設定（`vite.config.ts`）、Playwright の設定、`src/`、`e2e/`、`public/` を持つ。
`packages/api/` は、Orval の設定と生成物、`apiFetch`、CSRF token の読み取り、それらのテスト、テストの設定（`vite.config.ts`）を持つ。
`@frontend/api` は `exports` で `src` を直接公開し、ビルドしない（[公開する入口](api-client-orval.md#frontendapiの公開)）。
`packages/delivery/` は、配信点が付けるヘッダの値、バックエンドへ振り分けるパス、`index.html` を返す条件を持つ（[配信の約束](build-and-delivery.md#配信の約束)）。

2 つ以上の `package.json` が使う依存は、版を `pnpm-workspace.yaml` の `catalog:` に置き、各 `package.json` には `"catalog:"` と書く（[ADR-100](../adr/ADR-100-pin-shared-frontend-dependencies-in-pnpm-catalog.md)）。
1 つの package だけが使う依存は、その `package.json` に版を書く。
`frontend/lint/workspace-layout.test.js` が、2 つ以上の `package.json` に `"catalog:"` 以外で書いた依存を見つけて失敗する。

`packages/ui/` は、shadcn の部品、`cn`、テーマの CSS を持つ。
公開の形、Base UI を import できる場所、テーマの読み込みは [フロントエンドのUIとスタイル](ui-and-style.md#uiとスタイル) に従う。
`@frontend/ui` はアプリと `@frontend/api` を参照せず、`package.json` にも書かない。
`frontend/lint/workspace-layout.test.js` が、`package.json` に書かない package を Node で解決できないことを確かめる。`NODE_PATH` を空にして解決するのは、`vp` や pnpm の shim が `NODE_PATH` に足す `.pnpm/node_modules` から、宣言のない package も解決できてしまうためである。
書かなければ、pnpm の厳格な解決が、それらへの import を失敗にする。

現在の `apps/web/src` は、アプリケーションの起動、ルーティング、アプリシェル、routerの既定の状態表示、`QueryClient` の生成、国際化、テレメトリの初期化と送信、小さなutility、テストの準備のコードだけを持つ。

``` text
frontend/apps/web/src/
├── main.tsx
├── router-defaults.ts
├── router-defaults.test.tsx
├── style.css
├── api/
│   ├── preload-query.ts
│   ├── preload-query.test.ts
│   ├── query-client.ts
│   └── query-client.test.ts
├── i18n/
│   ├── index.ts
│   ├── index.test.ts
│   ├── i18next.d.ts
│   ├── resolve-locale.ts
│   ├── resolve-locale.test.ts
│   └── locales/
│       ├── ja.json
│       └── en.json
├── routeTree.gen.ts
├── routes/
│   ├── __root.tsx
│   └── _authenticated/
│       ├── route.tsx
│       ├── tenants.tsx
│       └── _tenant/
│           ├── route.tsx
│           ├── index.tsx
│           └── -index.test.tsx
├── components/
│   ├── app-shell.tsx
│   ├── route-pending.tsx
│   ├── route-error.tsx
│   └── route-not-found.tsx
├── lib/
│   ├── notice.ts
│   ├── notice.test.ts
│   ├── telemetry.ts
│   ├── telemetry.test.ts
│   ├── telemetry-sanitize.ts
│   └── telemetry-sanitize.test.ts
└── testing/
    ├── each-test.ts
    ├── msw.ts
    ├── query-client.ts
    └── render-route.tsx
```

``` text
frontend/packages/api/
├── orval.config.ts
├── vite.config.ts
└── src/
    ├── api-error.ts
    ├── api-error.test.ts
    ├── api-fetch.ts
    ├── api-fetch.test.ts
    ├── csrf.ts
    ├── csrf.test.ts
    ├── generated/models/
    └── testing/
        ├── each-test.ts
        └── msw.ts
```

``` text
frontend/packages/ui/
├── package.json        # exports で部品ごとに src を公開する
├── components.json     # shadcn add の出力先と alias
├── tsconfig.json
├── vite.config.ts      # テストと coverage の設定だけ。lint と fmt は書かない
└── src/
    ├── style.css       # Tailwind の読込とテーマの変数
    ├── button.tsx
    ├── button.test.tsx
    └── lib/
        ├── utils.ts
        └── utils.test.ts
```

`main.tsx` はcomposition rootであり、`api/query-client.ts` の `createQueryClient()` で `QueryClient` を作り、TanStack Routerを生成してProviderを接続する。
`createQueryClient()` は、`@frontend/api/unauthorized-redirect` の401の処理（`QueryCache` と `MutationCache` の `onSuccess` と `onError`）と、`@frontend/api/api-error` の再試行の判定（`defaultOptions.queries.retry` と `defaultOptions.mutations.retry`）を渡し、mutationの後に全queryを無効化する（[mutationの後のcache](routing-and-state.md#mutationの後のcache)）。
本番とテスト（`testing/query-client.ts`）は同じ関数で `QueryClient` を作る。
`main.tsx` は描画の前に `lib/telemetry.ts` の `initTelemetry()` を呼ぶが、SDKの読み込みを待たずに描画を始める。

`lib/telemetry.ts` はFaro Web SDK（`@grafana/*`）を呼ぶ唯一のファイルであり、featureとrouteとcomponentからSDKを呼ばない。
Session、View、Errors、WebVitalsを明示的に有効にし、routerが解決したroute templateと匿名session IDで例外、画面遷移、LCP、INP、CLSを相関する。
routerの既定のエラー表示（`components/route-error.tsx`）は、捕捉したエラーをこのファイルの `reportCaughtError` で送る。
SDKに依存しない `beforeSend` の縮約は `lib/telemetry-sanitize.ts` に分ける。
このファイルは `@grafana/*` を型も含めてimportせず、`lib/telemetry.ts` だけが呼ぶ。
SDKはビルド時の定数で有効にしたときだけ動的importで読み込み、既定の無効のビルドには含まれない（[ADR-068](../adr/ADR-068-collect-browser-telemetry-with-faro-via-collector.md)）。

CSP違反の報告はFaroと `lib/telemetry.ts` を通さない。
ブラウザが `Reporting-Endpoints` とCSPの `report-to` に従って `/csp-report` へ直接送るので、アプリのコードは何もしない。

`router-defaults.ts` はrouterの既定値（pending、error、not foundのcomponentとpreloadの設定）を一つのobjectにまとめ、`main.tsx` とrouteのテストが同じ値でrouterを作る。

`routes/_authenticated/route.tsx` は認証が要る画面のpathless layoutであり、アプリシェルを描画する。
サイドバーの上部（テナント名）、メニュー、下部（ログインした利用者）は、このrouteが `features/tenancy/components` のcomponentを組み、アプリシェルのslotへ渡す。
`routes/_authenticated/_tenant/route.tsx` はテナントを選んだ後だけ出す画面のpathless layoutであり、選んだテナントの確認だけを行う（[フロントエンドのルーティングと状態管理](routing-and-state.md#認証が要る画面とアプリシェル)）。

`routeTree.gen.ts` はTanStack Router pluginの生成物なので、生成元のroute fileを変更して再生成し、生成物を手で編集しない。
再生成の手順と検査は[フロントエンドのテストと検証](testing.md#生成物)にある。

現在は業務画面と業務APIがないため、`features` とglobal storeは存在しない。

## 目標のディレクトリ構成

最初の業務機能を追加した後は、必要な範囲で次の構成へ拡張する。

``` text
frontend/apps/web/src/
├── main.tsx
├── style.css
├── i18n/
├── routeTree.gen.ts
│
├── routes/
│   ├── __root.tsx
│   └── _authenticated/
│       ├── route.tsx
│       └── <route>/           # 形はルーティングと状態管理の規約に従う
│
├── features/
│   └── <business-feature>/
│       ├── pages/             # 画面（<screen>-page.tsx）とそのテスト
│       ├── components/        # feature固有componentがある場合だけ追加
│       ├── hooks/             # custom Hook（use-*.ts）がある場合だけ追加
│       ├── <関心>.ts          # Reactを使わない型、定数、純粋関数（module）
│       ├── schemas.ts         # 手書き入力schemaがある場合だけ追加
│       └── *.test.ts          # moduleのテスト
│
├── api/
│   ├── query-client.ts
│   └── preload-query.ts
│
├── components/
│   ├── app-shell.tsx
│   └── route-*.tsx
│
├── testing/                   # 最初のMSWテストを書くときに追加
│
└── lib/
```

生成したAPI clientは、アプリではなく `frontend/packages/api` に置く。

``` text
frontend/packages/api/
├── orval.config.ts
└── src/
    ├── api-error.ts           # ApiProblemErrorとエラーの判定、再試行の判定
    ├── api-fetch.ts           # custom mutator
    ├── csrf.ts
    ├── generated/
    │   ├── endpoints/
    │   │   └── <tag>/
    │   ├── models/
    │   │   ├── <tag>/
    │   │   └── shared/
    │   ├── mocks/             # OrvalのMSW生成を使う場合だけ追加
    │   └── zod/
    └── testing/
```

この構成は完成形の雛形ではなく、ファイルの所属を決めるための上限である。

空の `components`、`hooks`、`schemas.ts` は作らず、対応するコードが生じた時点で追加する。
`pages/` は、画面が一つの feature にも作る。
featureの直下には `.tsx` を置かず、`*-page.tsx` は `pages/` にだけ置く。
この配置は `frontend/lint/feature-layout.test.js` が検査する。

`app`、`services`、`stores`、トップレベル `hooks` は禁止しないが、現在はそれらが受け持つ独立した責務がないため追加しない。

## 業務機能の境界

**フロントエンド機能**は、利用者が目的を達成するための業務能力を表す。

対応するバックエンド業務モジュールがある場合は、`features/<business-feature>` とOpenAPI tagに同じ業務語彙を使う。

ただし、この対応は業務能力の対応であり、Java packageやControllerの一対一の写像ではない。

サーバー専用のbatch、外部連携、技術基盤には、利用者向けコードがなければフロントエンド機能を作らない。

反対に、一つの画面が複数のバックエンドモジュールを利用する場合は、画面側の利用者目的を一つのフロントエンド機能として扱う。

feature名には業務で使う名詞を使い、`management`、`common`、`misc` のように所属を判断できない名前を避ける。

featureから別featureのファイルは例外なくimportしない。

他のfeatureのdataや表示が要るときは、次の形で書く。

- **data**：`@frontend/api/endpoints` の生成Hookを直接使い、変換は使う側で生成Hookの `query` のoptionsの `select` に書く。
- **区分値の表示名**：catalogのkeyで引く（[componentの命名と設計](component-design.md#区分値の表示)）。
- **複数featureをまたぐ画面**：routeで合成する。
- **他のfeatureのcomponentを自分の画面の内側に置く場合**：routeから `children` かslot propで受け取る。

featureの公開ファイル（`public.ts`やfeature rootのbarrel file）は作らない。

この形で書けない場面が実際に出たときに、所有するfeatureの公開境界を定めるか、業務上独立したfeatureとして切り出すかを決める。

## 境界の検査

feature間の境界は、`frontend/lint/feature-boundaries.js` のOxlint JS plugin `feature-boundaries/no-cross-feature-import` が検査する。

この規則は、import元のファイルのfeature名とimport先の `@/features/<name>` を比べ、異なれば直し方（routeで合成する）とともに報告する。
対象は静的import、`export ... from`、`import()` である。
`../` によるimportは `import/no-relative-parent-imports` が禁じているため、この規則はaliasだけを見る。

共有層、route、Base UI、`fetch`、テスト用部品のimportの制限は、`no-restricted-imports`、`no-restricted-globals`、`no-restricted-properties` のoverrideで書いている。
TanStack Queryの取得とmutationのHookと `apiFetch` のimport、`src/api` の外でのcacheの書き換えも、同じoverrideで禁じている（[ルーティング](routing-and-state.md#ルーティング)）。
ファイルの範囲ごとに効く制限は[フロントエンドのLint設定](lint-config.md#ファイルの範囲ごとの制限)にある。

`@grafana/*` のimportは、`no-restricted-imports` のすべての禁止の一覧に加え、`src/lib/telemetry.ts` のoverrideだけで外している。
テストファイルもSDKをimportできない。
`no-restricted-imports` は静的importに加えて `import("@grafana/...")` の動的importも検出する。

jsPluginは、動的な境界規則をこの一本だけと想定している。
アプリやパッケージに分かれたとき、または動的な境界規則が三本を超えたときは、dependency-cruiserへ移る。
境界でない規則のjsPlugin（UIの組み合わせ、class名、componentとdataの書き方の検査など）は、この本数に数えない。
OxlintのJS plugin APIはalphaである。

## 共有コード

アプリシェル（header、layout）と、routerの既定のpending、error、not foundの表示と、複数のfeatureが使う操作の結果の通知（通知を作って出す `lib/notice.ts`）は `components/` と `lib/` の直下に置く。
通知を出す `Toaster` は、すべての画面の外の `routes/__root.tsx` に1つだけ置く（[ADR-154](../adr/ADR-154-show-operation-notices-as-toasts.md)）。
shadcnのprimitiveと `cn` は、アプリの外の `packages/ui`（`@frontend/ui`）に置く。

複数featureから使うという理由だけで、トップレベルに汎用的な `shared` ディレクトリを作らない。

現在は共有物の責務を `components`、`lib`、`@frontend/api`、`i18n` で直接表せるため、`shared` を加えても階層が一つ増えるだけである。

共有候補は、二つ以上のfeatureで同じ責務が確認でき、特定featureの業務語彙へ属さず、featureへ逆依存しない場合にだけ移動する。

`shared` を導入する場合は、`shared/ui`、`shared/lib`、`shared/api`、`shared/config` のように下位の責務を限定する。

その場合は既存の `@frontend/ui`、`lib`、`api` と役割を重複させず、どちらか一方へ統一する。

`shared/hooks` と `shared/utils` は責務が広がりやすいため、具体的な用途名を持つfeature非依存コードだけを置く。

利用箇所が一つしかないコードは、将来の再利用を予測して共有領域へ移さない。

## 依存方向

許可する主要な依存方向は次のとおりである。

``` text
main.tsx -> api/query-client.ts -> @frontend/api/api-error、@frontend/api/unauthorized-redirect、@frontend/api/tenant-change-redirect
         -> router-defaults.ts -> components
         -> lib/telemetry.ts -> @grafana/faro-web-sdk（動的import）
                             -> lib/telemetry-sanitize.ts
         -> routeTree.gen.ts -> routes
                                  |
                                  +-> features
                                  |
                                  +-> components
                                  |
                                  +-> @frontend/api

features -> @frontend/api
         -> @frontend/ui
         -> lib
         -> i18n

components -> @frontend/ui
           -> @frontend/api/api-error、@frontend/api/csrf、@frontend/api/unauthorized-redirect
           -> lib
           -> i18n
```

`main.tsx` はProviderとRouterの組立てだけを担当し、業務処理を持たない。

`routes` はfeature、アプリシェル、loaderに必要なquery options、route fileのcomponentが読む生成Hookを参照できる。

`features` は生成API、共通UI、utility、国際化を参照できる。

`api`、`components`、`lib`、`i18n` からfeatureとrouteを参照しない。

`components` が参照できる `@frontend/api` の入口は、`api-error`、`csrf`、`unauthorized-redirect` だけである。
送信の `api-fetch` と、`endpoints`、`models`、`zod` は参照せず、データの取得はrouteとfeatureが行う。
`lib` も同じ入口だけを参照できる。

アプリ内の共有層は、次の3段に分かれる。
同じ段の層どうしと、上の段の層は参照しない。

``` text
components、api（apps/web/src/api）  ← 互いに参照しない
i18n
lib                                  ← 最下層
```

`@frontend/ui` からアプリのコードを参照しない。

`@frontend/api` は `@frontend/ui` を `package.json` に書かないので、UIを参照できない。

featureからrouteを参照せず、routeの情報は `getRouteApi` で取る。

feature間のimportと循環依存を作らない。
循環は `import/no-cycle` が検査し、型だけのimportも数える。

これらの向きは[境界の検査](#境界の検査)に書いたlintが検査する。
テストファイルも、テスト用部品（[一覧](lint-config.md#ファイルの範囲ごとの制限)）を除いて、同じ向きの制限を受ける。

## テストの置き場所

テストは対象のコードと同じディレクトリに置く。
routeの近くのテストは、route候補に含めないようファイル名を `-` で始める。

複数のテストで使う準備のコード（MSWのserver、手書きのhandlerとfixture、共通のrender helper）は `src/testing/` に置く。
`src/testing/` は、準備のコードを2つ目のテストファイルで使うときに作る。
`src/testing/` はテスト用部品のimport制限の例外であり、coverageの計測対象から外している。

## 関連資料

- [フロントエンドのルーティングと状態管理](routing-and-state.md)
- [OrvalとAPI境界](api-client-orval.md)
- [フロントエンドのUIとスタイル](ui-and-style.md)
- [フロントエンドの国際化](i18n.md)
- [フロントエンドのテストと検証](testing.md)
- [ADR-032: Frontendを業務機能単位で構成する](../adr/ADR-032-organize-frontend-by-business-feature.md)

---
type: Convention
title: フロントエンドのルーティングと状態管理
description: TanStack Router の route file の責務と形、認証が要る画面の layout、画面の名前とパンくず、loader による server state の preload、生成 Hook による data の読み書き、状態表示の分担、mutation の後の cache の無効化と書き換えの範囲、操作の結果の通知、状態の置き場所、custom Hook を作る条件と置き場所と名前と戻り値、Effect と手書きのメモ化の禁止と代わりの書き方を定める。route、loader、mutation、state、Hook、Effect を追加または変更するときに読む。
tags: [convention, frontend, routing, state, react]
---

# フロントエンドのルーティングと状態管理

route file は URL と画面の接続だけを担当し、画面の実装は `features` に置く。
初期描画に必要な server state は loader から TanStack Query へ preload する。
状態は意味に対応する既存機構（React Hooks、TanStack Query、TanStack Router、TanStack Form）へ置き、global store を先に追加しない。
feature の custom Hook は具体的な用途名で表せる場合に作り、`features/<feature>/hooks/` にだけ書く。Effect は使わない（ADR-088）。

## ルーティング

`routes` はTanStack Routerのfile-based routingを定義する技術境界である。

route fileはpath、path parameter、search parameter、loader、error境界、画面componentの接続を担当する。

画面の表示ロジックと利用者操作は `features/<business-feature>` へ置き、route fileをpage実装の置き場にしない。

初期描画に必要なserver stateはloaderからTanStack Queryへpreloadし、componentのmount後に同じ取得を開始してwaterfallを作らない。

Orvalが生成したquery optionsだけで要件を表せる場合は、loaderで生成の `get<Operation>SuspenseQueryOptions()` を使い、componentで同じ引数の生成の `use<Operation>Suspense()` を呼ぶ。

別のtagの生成Hookは、他のfeatureから直接使ってよく、変換は使う側で生成Hookの `query` のoptionsの `select` に書く。

複数queryの合成、業務上の既定値、追加のselect処理が必要な場合だけ、用途を表すcustom Hookで生成Hookを組み合わせ、引数を組む関数はfeatureのmoduleに置く。

dataは生成Hookだけで読み書きする（[ADR-144](../adr/ADR-144-read-frontend-data-through-generated-hooks-and-tighten-lint.md)）。
TanStack Queryの `useQuery`、`useSuspenseQuery`、`useMutation` などの取得とmutationのHookと、`@frontend/api/api-fetch` は、`src/api`、`src/testing`、テストファイルの外でimportしない。
生成Hookと生成のquery optionsに `queryFn` を渡さない。
足りないAPIはOpenAPIに足して `task api-gen` で生成する。
importはOxlintの `no-restricted-imports` が、`queryFn` は `generated-api/no-query-fn-override` が検査する（[ファイルの範囲ごとの制限](lint-config.md#ファイルの範囲ごとの制限)）。
`useQueryClient` は、cacheを読むときだけ使う（[mutationの後のcache](#mutationの後のcache)）。

routeの近くへテストを置く場合は、TanStack Routerのroute候補に含めないよう、現在の規約どおりファイル名を `-` で始める。

## routeの形

routeはdirectory形式で書く。

一覧、新規、詳細、編集は `index.tsx` と名前付きのrouteで置き、親のlayout routeを作らない。

``` text
src/routes/
├── __root.tsx
└── _authenticated/
    ├── route.tsx          # アプリシェル
    ├── tenants.tsx        # /tenants（テナントを選ぶ画面）
    └── _tenant/
        ├── route.tsx      # 選んだテナントを確かめるbeforeLoad
        ├── members.tsx    # /members（所属の管理）
        └── items/         # 架空の品目の業務機能
            ├── index.tsx      # /items
            ├── new.tsx        # /items/new
            └── $itemId/
                ├── index.tsx  # /items/$itemId
                └── edit.tsx   # /items/$itemId/edit
```

`route.tsx` は、子が共有する `beforeLoad`、`loader`、`validateSearch`、layoutがあるときだけ作る。

`_` 接尾辞は、親のlayoutを共有する子のうち一部だけを外す場面に限る。

この形はlintでは制限しない。

URLのpathとparameterの命名は[フロントエンドのURL設計](url-design.md)に従う。

## 認証が要る画面とアプリシェル

認証が要る画面はpathless layoutの `_authenticated` の下に置く。

`_authenticated/route.tsx` に、配下に共通する `beforeLoad`（[画面の認可制御](authorization-ui.md)）とアプリシェルを置く。

layout routeにcomponentを持たせるなら、そのcomponentで `<Outlet />` を描画する。

テナントを選んだ後だけ出す業務の画面は、pathless layoutの `_authenticated/_tenant` の下に置く。
`_tenant/route.tsx` の `beforeLoad` が選んだテナント（`GET /api/v1/current-tenant`）を読み、typeが `/problems/tenant-not-selected` の403なら `/tenants` へ移す。
テナントを選ぶ画面の `_authenticated/tenants.tsx` は、ログインが要り、テナントが要らないため、`_tenant` の外に置く。
テナントを選んだ後は、routerで遷移せず、文書を `/` で読み直す。
選ぶ前に読んだ状態を持ち越さず、focusを文書の先頭に戻すためである。
業務の画面のloaderが同じ403を受けたときは、`RouteError` がテナントを選ぶ画面へのリンクを出す（[APIの認証、セッション、権限](../web-api/authentication-and-session.md#テナントを選ぶ)）。

`_tenant/route.tsx` の `beforeLoad` は、読んだテナントのIDを `@frontend/api/expected-tenant` の `pinExpectedTenant` で文書ごとに1回だけ覚える。
`apiFetch` は、覚えた値を同一originの `/api/` への要求に `X-Expected-Tenant-Id` として付ける（[画面が見ているテナントの照合](../web-api/authentication-and-session.md#画面が見ているテナントの照合)、[ADR-153](../adr/ADR-153-allow-tenant-reselection-and-verify-expected-tenant-header.md)）。
覚えた値は書き換えず、queryのcacheから都度読まない。
別のタブの切り替えの後に、サイドバーの再取得が画面の一覧より先に終わると、古い画面の操作が新しいテナントのIDで照合を通るためである。
この規則は `packages/api/src/api-fetch.test.ts` が確かめる。

## 画面の名前とパンくず

パンくずは「アプリ名 > 画面の名前」の形で、アプリ名を先頭に置く。
先頭の `_authenticated` のlayoutが `staticData: { breadcrumb: "title" }` を持つ。
`_authenticated` の下の画面のrouteは、`staticData` の `breadcrumb` に画面の名前のmessage keyを書く（`staticData: { breadcrumb: "tenancy.manageMembers" }`）。
ホーム（`/`）は名前を持たず、アプリ名が現在の画面になる。
アプリシェルのheaderのパンくずは、この名前から作る（[アプリの共有component](file-roles/shared-component.md#定義)）。
pathless layoutのうち、名前を持つのは `_authenticated`（アプリ名）だけで、`_tenant` などには書かない。
`src/router-defaults.ts` がTanStack Routerの `StaticDataRouteOption` に `breadcrumb?: ParseKeys`（i18next）を足しているので、`ja.json` にないkeyは型検査で失敗する。
名前はloaderから返さない。
loaderが失敗した画面のmatchには戻り値が無く、エラーを出す間のパンくずから画面の名前が消えるためである。

## 状態表示の分担

初期描画のdataは、loaderで生成された `get<Operation>SuspenseQueryOptions()` を `preloadQuery`（`src/api/preload-query.ts`）でcacheに入れ、componentは同じ引数で生成された `use<Operation>Suspense()` を呼んで読む。
`use<Operation>Suspense()` は中で同じ `get<Operation>SuspenseQueryOptions()` を作るので、query keyがloaderと一致し、loaderが入れたcacheを読む。
`preloadQuery` は、TanStack Queryが `ensureQueryData` の後継とする `queryClient.query()` を呼び、cacheにdataがあれば取得しない。
ただし、mutationの後に無効化されたqueryは取得し直すので、更新の後に遷移した画面は古い値を描画せずにpendingを表示する。
`ensureQueryData` は非推奨（Oxlintの `typescript/no-deprecated` が検出する）であり、suspense用のoptionsは `queryFn` を省略可能とする型のため `exactOptionalPropertyTypes` の下で `query` へそのまま渡せないので、loaderから直接呼ばない。

状態ごとの表示は次のように分担する。

- **Loading**：routerの `defaultPendingComponent`（`components/route-pending.tsx`）が表示する。
- **Error**：routerの `defaultErrorComponent`（`components/route-error.tsx`）が表示する。
- **存在しないresource**：loaderで `notFound()` を投げ、routerの `defaultNotFoundComponent`（`components/route-not-found.tsx`）が表示する。
  どのrouteにも一致しないURLでは、アプリシェルの外に出てheader、footer、`<main>` の landmark がほかにないので、componentが `StandaloneFrame` で包む。
  アプリシェルの中では包まず、`<main>` を重ねない。
  root routeに `notFoundComponent` を置かない。置くと配下のrouteの404もrootが受け、アプリシェルの外に出るためである。
- **Empty**と**Content**：画面のcomponentが分ける。

例外は、画面の主な内容とは別の補足の情報（別のモジュールが持つ状態など）を出す欄で、その欄の取得に失敗しても画面の残りの表示と操作を残す必要があるときだけにする。
その欄は、loaderでpreloadせず、欄のcomponentで生成されたsuspenseなしの `use<Operation>` で読み、LoadingとErrorを欄の中で出す。
欄の失敗は `RouteError` にならず、画面の残りはそのまま使える。
画面の主な内容と、取得できなければ画面が意味をなさないdataには、この例外を使わない。

アプリシェルのサイドバー（選んだテナントの名前とテナントの切り替え、ログインした利用者）は、この例外の一つの形である。
アプリシェルは `_authenticated` の境界の外に出せないので、欄の読み込み中と失敗のあいだは、欄の中にも何も出さない。
欄の失敗や403の再取得で、ヘッダーと画面を置き換えないためである。
ログアウトは利用者の欄のメニューにあるので、利用者を読み込む間と読めなかったときは出ない。

search parameterの `page` でページを切り替えるテーブル画面も、`page` を `loaderDeps` に入れて同じ分担で読む。
前のページの行の残り方と、`placeholderData: keepPreviousData` を使わないことは[テーブル画面のページング](table-screens.md#ページを切り替えたときの表示)に従う。

既定値は `src/router-defaults.ts` の `routerDefaults` にまとめ、`main.tsx` とrouteのテストが同じobjectを `createRouter` に渡す。

errorの表示はcatalogの文言を使い、`error.message` を画面に出さない。
`isTenantNotSelected` でも `isTenantMismatch` でもない403は、`RouteError` が権限がないことを伝える画面とトップへのリンクを出し、再試行は出さない。
再試行しても結果が変わらず、4xxは自動の再試行もしないためである。
取得済みのdataがある再取得の403は、`useSuspenseQuery` が投げないので、`src/api/query-client.ts` の `QueryCache` の `onError` がdataを消して `RouteError` に届け、403以外の失敗ではdataを残す。
必要な役割は文言に書かない。役割の構成が変わっても文言を直さずに済むようにするためである。

再試行は、`useQueryErrorResetBoundary` の `reset()` でqueryのerrorを戻してから `router.invalidate()` を呼ぶ。

401は `QueryCache` と `MutationCache` の `onError` がページ全体を遷移させる（`@frontend/api/unauthorized-redirect` の `createUnauthorizedRedirect()`）。
同じ文書でqueryかmutationが1回でも成功した後の401は `/session-expired` へ移り、それ以外の401（ブックマークや最初の訪問）はログインへ移る。
サーバーは有効期限切れと未認証を区別せず（業務の `type` を持つのは422と409だけである。[ADR-062](../adr/ADR-062-map-business-exceptions-to-404-409-422.md)）、区別できても次の訪問は同じ判定を受けるので、遷移先はその文書で成功を見たかを知るSPAが決める。
成功は `QueryCache` と `MutationCache` の `onSuccess` が `QueryClient` ごとのclosureに記録し、記録は文書が続く間だけ残る。
ログインへの遷移で文書を捨てるので、ログインの後の文書は成功の記録なしで始まる。
`/session-expired` は `_authenticated` の外の画面でAPIを呼ばず、「ログインし直す」のリンクでログインへ移る。
このため、成功の後の401は、バックグラウンドの再取得で受けたものも含めて、KeycloakのSSOセッションが残っていても、この画面で「ログインし直す」を1回押すまでログインし直さない。
入力中だった値は残らない。
どちらへ移るときも、遷移の前に、いまのpath、query、hashを戻り先としてsessionStorageに1つだけ保存する（`@frontend/api/login-return-to`）。
`/session-expired` は戻り先を消さない。
`/` のrouteの `beforeLoad` が戻り先を1回読んで消し、`new URL()` で解決した先が同一originのpathのときだけ、その画面へ移す。使えない値は `/` のまま表示する。
ログインの後に着く `/` と `/tenants` は保存しない。
戻り先はその tab の sessionStorage にあり、`/` を開くか `/logged-out` を開くまで残る。別のテナントを選んだときは、その画面が存在しないことがある。
テナントを複数持つ利用者は、テナントを選んだ後に文書を `/` で読み直すので、選んだ後の `/` が戻り先を読む。
前の文書が30秒以内にログインへ遷移していたら、次の文書の最初の401は遷移せず、戻り先も書き換えず、queryは `RouteError` に任せ、mutationは `noticeCallbacks` が一般の失敗として通知する。
`/session-expired` への遷移には30秒の抑止を掛けない。
この画面はAPIを呼ばず、次の文書は成功の記録なしで始まるためである。
文書が一度遷移を始めたら、同じ文書の後続の401は遷移を重ねない。
`location.assign` は新しい文書が届くまで今の文書を描画し続けるので、遷移を始めた文書の401（後続も含む）は `isLeavingOnUnauthorized()` が真になり、`RouteError` はエラーの画面を出さず読み込み中（`RoutePending`）を出す。
mutationの失敗の通知も、`@/lib/notice` の `noticeCallbacks` が `isLeavingOnUnauthorized()` を見て、真なら出さず遷移を待つ。
遷移を始めた文書では、mutationの後の全queryの再取得もしない。
取り直しは401を重ねるだけである。
前の文書の遷移の抑止で遷移しなかった401は真にならないので、`RouteError` がエラーと再試行を出す。
遷移を始めた文書が bfcache から戻ったら、読み込み中のまま止まらないよう、`createUnauthorizedRedirect()` が `location.reload()` で読み直す。
読み直した文書は成功の記録なしで始まるので、有効期限切れの画面からブラウザの戻る操作で戻ると、30秒を過ぎていてSSOのsessionが残っていれば、ログインし直す。
遷移の途中で利用者が中止すると、その文書は読み込み中のまま残り、読み直すまで再試行の操作はない。

typeが `/problems/tenant-mismatch` の403は、`QueryCache` と `MutationCache` の `onError` が、API を呼ばない `/tenant-changed` へ `location.assign` で移す（`@frontend/api/tenant-change-redirect` の `createTenantChangeRedirect()`）。
別のタブがテナントを切り替えたことを表し、画面は全読み込みのリンク（`<a href="/">`）で文書を読み直させる。
文書とテナントの関係は `active`、`switching`、`leaving` の1つの状態で持つ。
`leaving` は読み直す遷移を始めた状態で、ほかの状態へ戻らない。
移動は文書ごとに1回で打ち切る。
mutationの後の全無効化が、移った後にも403を返しうるためである。
`leaving` のあいだは、`MutationCache` の `onSettled` が全無効化もしない。
テナントを選び直す mutation（`meta: { switchesTenant: true }`）の実行中は `switching` になり、移動しない。
この文書の要求は前のテナントのIDを添えたままなので、メニューが閉じた後のポインタの下のリンクの先読みが403になっても、別のタブの切り替えではないためである。
成功した選び直しは、cacheが文書を `/` で読み直す。
選び直しの途中でメニューのcomponentが外れても、読み直す。
失敗した選び直しは、選択が変わらないので `active` に戻して全無効化する。
bfcacheから戻った文書（`pageshow` の `persisted`）が `active` でなければ、前のテナントの画面を残さないよう読み直す。

4xxの `ApiProblemError` は再試行しない。
ただし、408と429は再試行してよい応答なので（RFC 9110 §15.5.9、RFC 6585 §4）、5xxと同じく再試行する。
loaderの `preloadQuery` も `defaultOptions.queries.retry` に従い、5xx、408、429と通信の失敗は最大3回再試行してから `RouteError` になる。

mutationは `defaultOptions.mutations.retry`（`retryIdempotentMutation`）に従い、同じ変数で `mutationFn` を呼び直す。
変数の `headers` の `Idempotency-Key` も同じになる。再試行する失敗と回数は[再試行への備え](../web-api/http-methods.md#再試行への備え)が定める。
`Idempotency-Key` を送らないmutation（テナントの選択）は、生成Hookの `mutation` の options に `retry: false` を渡す。

route固有の `pendingComponent` や `errorComponent` は、`react/no-multi-comp` があるためroute fileとは別のファイルに置く。

## mutationの後のcache

mutationの後のcacheは次のとおりに扱う。

- mutationのたびに、`createQueryClient()`（`src/api/query-client.ts`）の `MutationCache` の `onSettled` が全queryを無効化する。成功でも失敗でも無効化し、描画中のqueryの再取得（再試行を含む）が終わるまで、mutationは `isPending` のままになる。
  ただし、成功したテナントの選び直し（`meta: { switchesTenant: true }`）は、cacheが文書を読み直すので無効化しない。
- cacheを書き換える `queryClient` のmethod（`setQueryData`、`invalidateQueries` など）は `src/api` の中だけで呼ぶ。featureとrouteは `useQueryClient` でcacheを読むだけにし、再取得はglobalの `onSettled` に任せる。`src/api` の外の呼び出しはOxlintの `no-restricted-properties` が報告し、対象のmethodは[ファイルの範囲ごとの制限](lint-config.md#ファイルの範囲ごとの制限)にある。
- 無効化の範囲を絞るときは、mutationに `mutationKey` か `meta` を付けてglobalの `onSettled` で分けるか、Orvalの `mutationInvalidates` を使う。
- query keyは生成された `get<Operation>QueryKey()` を使い、配列のkeyを手書きしない。OrvalのkeyはURLの文字列を先頭に持つので、手書きのkeyは一致しない。`src/api` の外で `queryKey` に配列を書くと、Oxlintの `generated-api/no-handwritten-query-key` が報告する。
- `router.invalidate()` は呼ばない。例外は、mutationの結果が `beforeLoad` やloaderの戻り値（`useLoaderData` で読む値）を変える場合である。
- 画面遷移と通知は `mutate` に渡すcallbackに置き、生成Hookの `mutation` のoptionsやglobalのcallbackに置かない。`mutate` のcallbackは再取得が終わった後に呼ばれるので、最新のcacheを読める。生成Hookの `mutation` のoptionsに書いた `onSuccess`、`onError`、`onSettled` は、Oxlintの `generated-api/no-mutation-callbacks-in-options` が報告する。
  通知の出し方は[操作の結果の通知](#操作の結果の通知)に従う。
- `src/api` で応答を `setQueryData` でcacheに書くときは、cacheの形（`{ data, status, headers }`）と型をqueryの型に合わせる。
- mutationの結果が非同期のListenerで後から決まるとき（確定の後に別のモジュールが記録する結果）は、無効化の再取得だけでは結果を拾えない。
  queryの `refetchInterval` を関数にし、結果がない間だけ読み直し、期間か回数の上限を名前付きの定数で置き、失敗したら止める。
  上限を過ぎたら読み直しのボタンを出し、状態の文言はlive regionに入れる。

409が返る画面の扱いは[更新の競合（409）の画面の扱い](update-conflicts.md)に従う。

## 操作の結果の通知

操作の成功と失敗は、`@/lib/notice` の `noticeCallbacks` で作ったcallbackを `mutate` に渡して通知する（[ADR-154](../adr/ADR-154-show-operation-notices-as-toasts.md)）。
`success` は省けず、成功を通知しない操作は明示して `undefined` を渡す。
globalのcallbackは通知しないので、callbackを渡し忘れた画面には既定の通知もない。
生成Hookから取り出した `mutate` を第2引数なしで呼ぶと、Oxlintの `generated-api/require-mutation-notice` が報告する。
`mutateAsync` は、呼び出し側がrejectを扱うので対象にしない。
通知は `routes/__root.tsx` に1つだけ置いた `Toaster` にToastで出し、画面の中に通知の領域を置かない。
画面とHookは `@frontend/ui/toast` をimportせず、importしてよいファイルは[ファイルの範囲ごとの制限](lint-config.md#ファイルの範囲ごとの制限)の「Toastのmanager」にある。

成功の後に画面を移る操作や、400を入力欄の誤りに振り分ける操作は、`noticeCallbacks` が返したcallbackを包んで呼ぶ。
次の `navigate` と `showFieldErrors` は、その画面が持つ処理の例である。

```ts
const notices = noticeCallbacks(t, {
  success: t("items.notice.created"),
  conflict: t("items.notice.duplicated"),
  unprocessable: t("items.notice.rejected"),
});
mutate(variables, {
  onSuccess: () => {
    notices.onSuccess();
    void navigate({ to: "/items" });
  },
  onError: (error) => {
    if (!showFieldErrors(error)) {
      notices.onError(error);
    }
  },
});
```

- 見出しはなぜ失敗したか（backendの `title`）を、説明は次にすること（操作ごとのcatalogの文）を伝える。
  見出しと説明は別の要素に出し、1つの文字列に連結しない。
  `problem` か `title` がないときと、5xxとネットワークの失敗は、見出しと説明をcatalogの一般の文にする。
  `detail` と `error.message` は出さない。
  更新の409と作成の409の説明の書き分けは[更新の競合（409）の画面の扱い](update-conflicts.md)にある。
- 401で遷移する間と、テナントの不一致の403（[ADR-153](../adr/ADR-153-allow-tenant-reselection-and-verify-expected-tenant-header.md)）は、新しい文書が届くまで今の画面が残るので、`noticeCallbacks` は通知しない。
- 失敗の通知は自動で閉じず、利用者が閉じるまで残る。
  成功の通知はBase UIの既定の時間（5秒）で閉じる。
- 次の操作を送るときも、前の通知を閉じない。
- 画面を読み込めなかったこと（`RouteError`）、入力欄の誤り、状態だけを出す画面は、通知にしない。

## React Hooksと状態

React componentはfunction componentとHooksで実装する。

HooksはReactのstate、context、effectなどをfunction componentから使うための標準機構であり、アプリケーション全体の層を表すものではない。

状態は、その意味に対応する既存機構へ置く。

- **Local UI state**：開閉、選択中のtab、一時的な入力などをReactの `useState` または `useReducer` で扱う。
- **Server state**：API response、loading、error、cache、再取得をTanStack Queryで扱う。
- **URL state**：共有可能な検索条件、page、sorting、filterをTanStack Routerのsearch parameterで扱う。
- **Form state**：入力値、検証、送信状態をTanStack Formで扱う。
- **Derived value**：既存stateから計算できる値はstateへ複製せず、render中または純粋関数で求める。

これらで扱えない共有stateが実在するまでは、ReduxやZustandなどのglobal storeを追加しない。

featureのcustom Hookは、`useMemberActions` のような具体的な用途名で表せる場合に作る。
stateful logicの再利用、外部systemとの同期、画面のmutation、form、通知の状態をcomponentから分けること、のどれでもよい。
呼び出し元が一つの画面だけでもよく、再利用の有無は判断しない。

一回の `useState` を隠すだけのHook、生成Hookをそのまま返すだけのwrapper Hook、`useMount` のようにReact lifecycleを言い換えるHookは作らない。

featureのHookは、状態と操作をobject literalで返す（`return { order, handleConfirm }`）。
`features/*/hooks/**` のexportしたHookが、生成Hookの結果、`useState` の組、配列を返すと、Oxlintの `react-rules/hook-returns-object` が報告する。

日付変換、金額計算、responseの整形など、React stateを使わない処理は通常のTypeScript関数にする。

Hookはcomponentまたは別のcustom Hookのトップレベルから呼び、条件分岐、loop、event handler、通常の関数から呼ばない。

### 手書きのメモ化の禁止

React Compilerを有効にしているため、`useMemo`、`useCallback`、`React.memo` は書かない（[ADR-156](../adr/ADR-156-ban-hand-written-memoization-in-frontend.md)）。
Oxlintの `react-rules/no-memoization` が検出し、`task fe-check` とCIで失敗にする（検出する形と限界は[Lint設定](lint-config.md)）。
`packages/ui` は、shadcnの部品が上流の書き方のままなので対象外である。

参照の同一性を保つ必要がある値（router、QueryClientなど）は、モジュールのscopeで作る（`main.tsx`）。
componentごとに作る必要があるときだけ、`useState` の遅延初期化で持つ。
`useMemo` はReactが値を捨てることがあるので、同一性を保証しない。
`useRef` は、render中に `ref.current` を読むと `react/refs` が報告するので使えない。
`react/hook-use-state` はsetterを求めるので、作り直さない値は理由を書いて外す（`apps/web/storybook/route-screen.tsx`）。

### Effectの禁止

`useEffect`、`useLayoutEffect`、`useInsertionEffect`、`useEffectEvent` は使わない（[ADR-088](../adr/ADR-088-ban-react-effects-in-frontend.md)）。
Oxlintの `react-rules/no-effect`（`frontend/lint/react-rules.js`）が、`react` からの名前付きimport、再export、default importの名前（`React.useEffect`）の参照、分割代入を検出し、`task fe-check` とCIで失敗にする。
自前の関数で包んだEffectは検出しないため、reviewで確認する。

Effectの代わりに、次の形で書く。

- **画面のtitle**：componentの中に `<title>` を描画する。
- **そのcomponentが描画する要素に結び付く処理**：ref callbackを使い、後始末はcleanup関数で返す。
  ref callbackは関数の同一性が変わるたびに再実行されるため、本体は何度呼んでも同じ結果になる形にする。
- **要素に結び付かない外部のstoreの購読**：`useSyncExternalStore` を使う。
- **propsやstateから計算できる値**：stateで持たず、render中に計算する。
- **利用者の操作に応じた処理**：送信や通知は、その操作のevent handlerで行う。
- **propが変わったときのstateの初期化**：stateをすべて戻すときは親から `key` を渡してcomponentを作り直し、一部だけを調整するときはrender中に計算する。
  path parameterが変わったときは、routerの `defaultRemountDeps`（`router-defaults.ts`）がroute componentを作り直すので、`key` を渡さない。
- **route全体の例外の報告**：routerの `defaultOnCatch` に置く（`router-defaults.ts`）。
- **server stateの取得**：[ルーティング](#ルーティング)のとおり、loaderとTanStack Queryで取得する。

ref callbackは、Effectに向けた `react/set-state-in-effect` などの検査が効かない。
ref callbackの中でstateを更新したり、serverへ取得したりしない。

どうしてもEffectが要る場面（第三者のwidgetの初期化など）は、行単位の `oxlint-disable` に理由を書く。
その場面が繰り返し生じるなら、ADR-088を見直す。

### Hookの名前とファイル

`use` で始まる名前は、Hookを呼ぶ関数だけに付ける。

Hookを呼ばない関数に `use` を付けると、Rules of Hooksの制約が呼び出し側にかかり、条件分岐の中から呼べなくなるためである。

Hookを呼ぶのに `use` で始まらない関数は、Oxlintの `react/rules-of-hooks` が検出する。

Hookを呼ばない関数に `use` を付ける形はOxlintが検出しないため、reviewで確認する。

Hookのファイル名は `use-media-query.ts` のようにHook名をkebab-caseにし、Oxlintの `unicorn/filename-case` が検査する。

置き場所は[目標のディレクトリ構成](architecture.md#目標のディレクトリ構成)のとおり、custom Hookがあるfeatureの `hooks/` とする。

featureのcustom Hookの定義（`use` で始まる名前の変数に代入したアロー関数）は、featureの `hooks/` にだけ書く。
複数のfeatureが使うHookは今は存在せず、必要になったときに置き場所を決める。

Reactのstateを使わない処理は、Hookにせずfeatureのmoduleの関数にする（[feature の module](file-roles/feature-module.md)）。
この配置を守る検査は[フロントエンドのLint設定](lint-config.md#ファイルの範囲ごとの制限)にある。

custom Hookのテストは[テスト観点の割り当て](test-strategy.md#観点ごとのテスト)に従う。

## 関連資料

- [フロントエンドアーキテクチャ](architecture.md)
- [OrvalとAPI境界](api-client-orval.md)
- [フロントエンドのテストと検証](testing.md)
- [ADR-023: TanStack Form と Zod を採用する](../adr/ADR-023-adopt-tanstack-form-and-zod.md)
- [ADR-026: OXCでReact Compilerを有効化する](../adr/ADR-026-enable-react-compiler-with-oxc.md)
- [ADR-032: Frontendを業務機能単位で構成する](../adr/ADR-032-organize-frontend-by-business-feature.md)
- [ADR-088: フロントエンドで useEffect を禁止し、Oxlint で止める](../adr/ADR-088-ban-react-effects-in-frontend.md)
- [React: Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks)
- [React: Rules of Hooks](https://react.dev/reference/rules/rules-of-hooks)
- [React: You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect)
- [React: Synchronizing with Effects](https://react.dev/learn/synchronizing-with-effects)
- [React: Separating Events from Effects](https://react.dev/learn/separating-events-from-effects)
- [TanStack Router: External Data Loading](https://tanstack.com/router/latest/docs/framework/react/guide/external-data-loading)
- [TanStack Router: Authenticated Routes](https://tanstack.com/router/latest/docs/framework/react/guide/authenticated-routes)
- [TanStack Router: Not Found Errors](https://tanstack.com/router/latest/docs/framework/react/guide/not-found-errors)
- [TanStack Query: Prefer the use of queryOptions](https://tanstack.com/query/latest/docs/eslint/prefer-query-options)

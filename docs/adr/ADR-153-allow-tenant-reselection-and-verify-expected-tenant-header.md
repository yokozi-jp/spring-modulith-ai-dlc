---
type: ADR
title: 'ADR-153: テナントの選び直しを許し、画面が見ているテナントの ID を要求に添えさせて、サーバーが選択中のテナントと照合する'
description: ADR-101 の「選んだ後の再選択は 422、切り替えはログインし直し」を改め、PUT /api/v1/current-tenant で選び直せるようにする決定。他のタブの古い画面の操作が切り替え後のテナントで実行されないよう、SPA は文書を開いた時点のテナントの ID を X-Expected-Tenant-Id で送る。TenantSelectionFilter は、更新系の要求では必須、読み取りでは付いていれば、束縛するのと同じ値と照合し、違えば /problems/tenant-mismatch の 403 で拒否する。header はテナントを選ぶ根拠にせず、束縛するテナントは常にセッションの権限から取る。
tags: [adr, security, tenancy, session, api, frontend]
---

# ADR-153: テナントの選び直しを許し、画面が見ているテナントの ID を要求に添えさせて、サーバーが選択中のテナントと照合する

## Status

Proposed

## Date

2026-12-10

## Context

[issue #932](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/932) は、ログインしたまま、サイドバーから所属する別のテナントへ切り替えたいという要望である。
今のバックエンドは、テナントを選んだ後の再選択を 422（`/problems/tenancy/tenant-already-selected`）で拒否し、切り替えをログインし直しにしている（[ADR-101](ADR-101-keep-tenants-and-roles-in-app-database.md)、`CurrentTenantController#select`）。
ログアウトは IdP の SSO セッションも終わらせるので、切り替えのたびに IdP で認証し直すことになる。

再選択を許すと、他のタブの古い画面の問題が起きる。
選んだテナントはセッションの認証が持つ権限 `TenantMembershipAuthority` だけで、セッションはブラウザの全タブで共有される。
タブ A がテナント X の画面のままタブ B が Y へ切り替えると、タブ A の操作は Y で実行される。
同じ利用者が X と Y の両方で管理者で、同じ userId が両方にいれば、タブ A の「メンバーを外す」が Y のメンバーに効く。

既存の仕組みは、この取り違えを止めない。

- 楽観ロックの `lockNo` は止めない。
  `lock_no` は INSERT で `1` になるので、新しい 2 つのテナントでは値が同じで、X の画面の `lockNo` が Y でも一致する。
- RLS（[ADR-107](ADR-107-isolate-tenants-with-rls-set-per-transaction.md)）は、束縛したテナントの外の行を隠すだけで、「画面が見ていたテナント」と束縛したテナントのずれを検出できない。
- 自動の再試行（[ADR-126](ADR-126-require-idempotency-key-on-all-non-safe-business-apis.md)）が切り替えをまたぐと、再試行は Y で別の要求として受け付けられる。
  キーの組は `(tenant_public_id, 利用者の ID, キー)` だからである。
- 画面の側に古さを知る手段がない。
  `preloadQuery` は、無効化されていない query を取り直さない。

制約となる既存の判断は次のとおり。

- #369 と ADR-101 は、テナントをサーバー側のセッションからだけ取ると決めた。
  ADR-101 は、リクエストごとにテナントの ID を header で送る案（選択肢 2）を、「確かめ忘れた 1 つの API がそのまま別のテナントへの操作になる」として退けた。
- [ADR-105](ADR-105-bind-tenant-to-request-and-event-context.md) は、`TenantContext.call` を呼べるクラスを ArchUnit の `tenantIsBoundOnlyByAllowedCallers` で限る。
- ADR-101 は、役割が変わったときにセッションの ID を作り直さない。
  同時に送られたほかのリクエストが前の ID の Cookie で 401 になるためである。

## Decision

### 1. 選び直しを許す

`PUT /api/v1/current-tenant` で、テナントを選んだ後にも選び直せるようにする。

- `CurrentTenantController#select` の「すでに選んでいる」の 422 と、`TenantSelectionFailure.TENANT_ALREADY_SELECTED`、その title のキー（`problem.title.tenancy/tenant-already-selected`）を消す。
  所属がないテナントの 422（`NOT_TENANT_MEMBER`）は変えない。
- 前のテナントの権限と役割は残らない。
  `TenantSession#withTenant` が、`TenantMembershipAuthority` をすべて外してから新しい 1 つだけを足すためである。
- 同じテナントを選び直しても 204 にする。
- セッションの ID は、テナントを選んでいない状態からの最初の選択でだけ作り直す。
  選び直しでは作り直さず、`TenantSession#update` と同じく認証だけを書き換える。
  理由は、ADR-101 が役割の変更で作り直さない理由と同じである。
  他のタブで処理中の要求の保存が、古い ID を書き戻しうる。
  `JdbcIndexedSessionRepository` の `UPDATE_SESSION_QUERY` は、`SET SESSION_ID = ?` を `WHERE PRIMARY_ID = ?` で発行する。
  書き戻しは実在する。
  `TenantSelectionTest#requestInFlightDuringTheSessionIdChangeWritesTheOldIdBack` が、作り直している間に処理中だった要求の保存が古い ID を書き戻し、新しい ID の Cookie が 401 になることを示す。
  `requestInFlightDuringReselectionKeepsTheSessionAndTheNewTenant` が、作り直さなければ Cookie が有効なまま、新しいテナントが残ることを示す。
  ログインがすでに ID を作り直しているので、固定の攻撃に使える選択前の ID は、選び直しの時点で残っていない。
  OWASP の「権限の水準が変わったら作り直す」の読み方としては緩くなる。
  この緩みを Consequences に書く。
- セッションの作成時刻は変わらないので、切り替えを繰り返しても最長の期間を延ばさない（[ADR-135](ADR-135-add-absolute-session-lifetime-and-explicit-idle-timeout.md)）。
- 切り替えた後の SPA は、文書を読み直す（`globalThis.location.assign("/")`）。
  `tenants-page.tsx` が最初の選択の後にしている処理と同じで、前のテナントの cache、画面の状態、focus が残らない。

### 2. 画面が見ているテナントを申告させ、サーバーが照合する

SPA は、`/api/` への同一 origin の要求に `X-Expected-Tenant-Id` を付ける。
値は、画面を読み込んだ文書が最初に見たテナントの `public_id`（UUID の文字列。
引用符は付けない）である。
サーバーは、選択中のテナントと照合するだけで、この header でテナントを選ばない。

| 要求                    | header がない                   | 値が不正、または選択中のテナントと違う |
| ----------------------- | ------------------------------- | -------------------------------------- |
| GET、HEAD、OPTIONS 以外 | 403 `/problems/tenant-mismatch` | 403 `/problems/tenant-mismatch`        |
| GET、HEAD、OPTIONS      | 通す                            | 403 `/problems/tenant-mismatch`        |

- **対象の要求**：`TenantSelectionFilter` の `REQUIRES_TENANT` に当たる要求。
  `/api/**` から、`GET /memberships`、`GET /current-user`、`PUT /current-tenant` を除く。
  この 3 つは、テナントを選ぶ前、または選び直すために使うので、照合しない。
  古い画面のタブから別のテナントへ選び直せなければ、古さから抜け出せないためである。
  `GET /current-tenant` は対象にする。
  SPA が最初に読むときは値がなく通り、2 回目以降の再取得が、別のタブの切り替えに気づく手段になる。
- **更新系は必須にする**：付け忘れが、保護を黙って外すことを避けるためである。
  守りが落ちる誤りは、403 として見える。
  SPA を通らないクライアントがセッションのテナントで更新する場合は、同じタブの問題を持つので、header を付ける。
- **読み取りは任意にする**：SPA は読み取りにも付けるので、古いタブの再取得が 403 になり、書き込みの前に気づける。
  header のない GET（DAST の ZAP、`curl`）は、これまでどおり通る。
- **値の読み方**：2 行以上、空、UUID でない、別のテナント、のどれも同じ拒否にする。
  header を UUID として読まず、束縛するテナントの正規の文字列と、大文字と小文字を区別せずに比べる。
  `UUID.fromString` は 36 文字でない値や符号の付いた値も読むためである。
- **順序**：`recheckedTenant` が所属を引き直し、選択が残っていることを確かめた後、束縛の前に照合する。
  選択が外れていれば、先に `tenant-not-selected` の 403 になる。
  照合は `AuthorizationFilter` の前なので、権限不足の `about:blank` の 403 ではなく、不一致の 403 になる。
  拒否は Controller、CommandHandler、`Idempotency-Key` の書き込みに届かない。
- **束縛は変えない**：照合と束縛は、`recheckedTenant` の戻り値という同じ値から行う。
  比べてから束縛するまでに、セッションを読み直さない。
  header の値は、`TenantContext.call`、Controller、CommandHandler に渡さない。
  ADR-105 と `TenantSelectionFilter` の Javadoc の「リクエストの header、パス、本文から取らない」は、「header は照合にだけ使う」と書き直す。

照合と束縛が同じ値なので、別のタブの切り替えが要求の途中で commit されても、書き込みは画面が見ていたテナントに対してだけ実行される。

| 場合                                                            | 結果                                                         |
| --------------------------------------------------------------- | ------------------------------------------------------------ |
| 切り替えの commit より前に認証を読んだ（X の権限）。header は X | X で最後まで実行される                                       |
| 切り替えの commit より後に認証を読んだ（Y の権限）。header は X | 403 の不一致で、副作用がない                                 |
| 照合の後、実行中に切り替わった                                  | X で最後まで実行される。切り替えより前の操作として説明できる |

`recheck` が古い認証をセッションへ書き戻して、別のタブの切り替えを巻き戻す可能性は残る。
その場合も、巻き戻った後の要求は、header と選択が食い違えば 403 になり、Y のつもりで X へ書く経路は起きない。

### 3. 拒否の status と problem type

不一致は、type が `/problems/tenant-mismatch` の 403 にする。

- `shared.security` に `TenantMismatchException`（`AccessDeniedException` の下位クラス）を置き、`ApiExceptionHandler` が `CommonProblem.TENANT_MISMATCH(HttpStatus.FORBIDDEN)` にする。
  `TenantNotSelectedException` と同じ経路である。
- 専用の type を持つ 403 には、`csrf-token-invalid`、`cross-origin-request-rejected`、`tenant-not-selected` の前例がある。
- 409 にしない理由は、SPA が 409 を `lockNo` などの競合の通知として扱うこと（`notice.ts`、`isStateConflict`）と、`status-codes.md` が 409 を楽観ロックの競合などに割り当てていることである。
  412 は、`status-codes.md` が使わないと決めている。
- title は `messages.properties` と `messages_ja.properties` に足す。
  日本語は「画面のテナントが切り替わっています」とする。
  detail は返さない。

### 4. SPA

- `packages/api` に、文書単位の値を 1 つ持つモジュールを置く。
  `_authenticated/_tenant/route.tsx` の `beforeLoad` が、`GET /current-tenant` の結果で、まだ値がなければ 1 回だけ書く。
  書き換えない。
- 値を、そのときの query の cache から都度読んではならない。
  タブが前面に戻ると、サイドバーの選んだテナントの再取得が、メンバーの一覧の再取得より先に終わりうる。
  都度読む値は、画面にまだ X の一覧と `lockNo` が出ている間に Y になり、X の画面の操作が照合を通って Y で実行される。
- `apiFetch` の `requestHeaders` が、`X-XSRF-TOKEN` と同じく、同一 origin の要求に値があれば付ける。
  operation の parameter には載せない。
  値は操作ごとでなく文書ごとに 1 つで、載せると Orval が全 operation に `headers` 引数を要求するためである。
  自動の再試行も同じ文書で動くので、再試行には同じ値が付く。
  切り替えをまたいだ再試行は 403 の不一致になり、再試行されない。
- `api-error.ts` に `isTenantMismatch` を足す。
  `QueryCache` と `MutationCache` の `onError` が、`createUnauthorizedRedirect` と同じ形の `createTenantChangeRedirect`（`packages/api`）で、API を呼ばない `/tenant-changed` の画面へ移す。
  状態は `active`、`switching`、`leaving` の 1 つで持ち、`leaving` から戻らない。
  画面は「別のタブでテナントが切り替わりました」と伝え、`<a href="/">` の全読み込みで文書を読み直す。
  `onSettled` の全無効化が、移った後にも 403 を返しうるので、移動は 1 回で打ち切る。
  この文書が選び直している間と、成功の後は、移動しない。
  この文書の要求は前のテナントの ID を添えたままなので、メニューが閉じた後のポインタの下のリンクの先読みが 403 になり、切り替えた画面自身が `/tenant-changed` へ移るためである。
  選び直しが失敗したら、選択は変わっていないので、移動を戻す。
  成功した選び直しの読み直しは、画面の component ではなく cache が行い、メニューが外れても読み直す。
  bfcache から戻った文書が `active` でなければ、読み直す。
  `RouteError` の 403 の分岐は、`isTenantMismatch` でも `isTenantNotSelected` でもない 403 だけを権限不足として扱う。
- サイドバー上部のドロップダウン（`dropdown-menu`。
  #930 と共有し、先に着手した側が足す）が、`useListMemberships` で一覧を取り、`useSelectTenant({ mutation: { retry: false, meta: { switchesTenant: true } } })` で選び直す。
  成功したら文書を読み直す。
  失敗したら問題の title を出し、自動で再試行しない（ADR-126）。

### 5. 契約と文書

- header は契約の operation に載せない。
  `X-XSRF-TOKEN` と同じ、SPA が `apiFetch` で付ける横断の約束にする。
  名前と意味は `docs/web-api/headers.md` に書く。
- `OpenApiConfig` の `ForbiddenProblem` の説明に `/problems/tenant-mismatch` を足す。
  `ProblemDetail.type` の `x-extensible-enum` は `CommonProblem` から作られる。
  `/problems/tenancy/tenant-already-selected` は消える。
  `selectTenant` の説明の「テナントを切り替えるには、ログインし直す」を直す。
- `CONTRACT_VERSION` は上げない。
  まだリリース前で、クライアントは同じ配備の SPA だけだからである。
- ADR-101 と ADR-105 は Proposed なので、`Amended by` を使わず、同じ Pull Request で Decision を直接書き直し、理由を Context に残す。
  ADR-126 は Accepted なので、`Amended by` を足す。
- `docs/web-api/authentication-and-session.md` のテナントを選ぶ節、`docs/web-api/status-codes.md`、`docs/frontend/routing-and-state.md` を直す。

### 6. 検査

- `TenantSelectionTest#selectedTenantCannotBeSwitchedWithoutSigningInAgain` は、この変更で落ちる。
  選び直しで権限が置き換わること（MEMBER の X から ADMIN の Y へ。
  `ROLE_MEMBER` が残らない）、セッションの ID と作成時刻が変わらないこと、所属のないテナントは 422 のままであることに書き換える。
- 他のタブの古い画面の再現を、本物の Security filter chain と DB のセッションで足す。
  ADMIN として X と Y に所属し、同じ userId のメンバー U が両方にいる。
  別のクライアントが Y へ切り替えた後、X の header を付けた「メンバーを外す」が 403 になり、Y の U が残る。
  header なしの更新、不正な値、一致する更新、header なしの GET も確かめる。
- `TenantSelectionFilterTest`：不一致のとき chain を呼ばず、束縛されない。
  一致のとき、束縛されるのは認証の権限のテナントで、header の値ではない。
- `ProblemTypesTest` の一覧に新しい type を足し、消えた type を外す。
  `ObservabilityContractTest` に、拒否のログが `problem.type` と `user.id` を持ち `tenant.id` を持たないことを足す。
- `api-fetch.test.ts`：値があるときだけ付く、別 origin へ付かない、値は最初の 1 回だけ保存される。
- Playwright の E2E：同じ browser context の 2 つのページで、ページ B が切り替えた後、ページ A が `/tenant-changed` になること。
  seed の `test-user` は両方のテナントで MEMBER で、画面から更新できる操作がなく、flow の spec で API の応答を置き換えられない（`docs/e2e/testing-strategy.md`）。
  そのため、ページ A は更新ではなく、メンバー管理のリンクの読み取りで確かめる。
  要求が切り替え前のテナントの ID を持ち、403 を受け、`/tenant-changed` に着くこと。
  SPA の送り忘れや綴りの誤りは、読み取りが照合を通って権限不足の 403 になるので、このテストが検出する。
  更新を確かめる E2E は、管理者が両方に所属する seed を足すときに足す。
- `exhaustive-verify-tenant-context` の `covered-files.txt` が `TenantSelectionFilter.java` の SHA-256 を持つので、変更すると `task formal-verify-sync` が落ちる。
  照合は `TenantContext.call` の外で投げるので、モデルの範囲は変わらない見込みである。
  モデルを読み直して記録を進める。
- DAST の `docker/zap/scripts/httpsender/valid-inputs.js` が、更新系の要求に `X-Expected-Tenant-Id` を足す。
  MockMvc の更新系のテストは、`testkit` の補助 1 つで header を付ける。
- 新しい ArchUnit の規則は足さない。
  header の値が束縛に届くには `TenantContext.call` の呼び出し元を増やす必要があり、`tenantIsBoundOnlyByAllowedCallers` が落ちる。
  Controller が header を読んでログや応答に使うことは、機械では止められず、レビューに任せる。

### 確かめた点

- **セッション ID の書き戻し**：実在することを、上の 2 つのテストで確かめた。
  このため、選び直しではセッションの ID を作り直さない。

## Consequences

### Positive

- 他のタブの古い画面からの更新は、切り替え後のテナントで実行されない。
  #932 の例（Y のメンバーが外れる）は 403 になる。
- 自動の再試行が切り替えをまたぐ場合と、古い画面が読み取りの結果を出す場合も止まる。
  読み取りは、古いタブの再取得が 403 になり、更新の前に気づける。
- 選んだ状態の正本は、認証の権限 1 つのままである。
  header でテナントを選ぶ経路は生まれず、RLS の前提も変わらない。
- 照合と束縛が同じ値なので、確認と束縛の間の競合を、セッションの保存先の挙動に頼らずに閉じる。
- 戻しやすい。
  照合と SPA の送信を消し、422 を戻せば、元の挙動になる。
  パスにテナントを入れる案へ進むことも妨げない。
- ログインし直しなしで、サイドバーから切り替えられる。

### Negative

- 2 つのタブで別のテナントを同時に操作できない。
  後から切り替えたタブが勝ち、もう一方は次の要求で `/tenant-changed` になり、入力途中の内容を失う。
  並行操作の要望が出たら、パスにテナントを入れる案を別の ADR で決め直す。
- 検出は、古いタブが次に API を呼んだときになる。
  凍結または背景のタブでは遅れる。
- 検査の強さは SPA の規律に依る。
  申告する値を cache から読む変更が入ると、検査が空になる。
  値は最初の 1 回だけ保存する規則を `api-fetch.test.ts` で守る。
- header が契約にないので、Spectral は付け忘れを検査できない。
  名前がフロントエンドとバックエンドの両方に文字列で現れる（CSRF の Cookie の名前と同じ形の約束）。
- 選び直しでセッションの ID を変えないので、OWASP の読み方より緩い。
- `TenantSelectionFilter` が formal-verify の対象なので、変更のたびに同期の記録を進める手間がある。
- 更新系の MockMvc のテストと DAST の script が header を付ける変更を要する。

### Neutral

- 他のタブへの切り替えの通知（`BroadcastChannel`）は、この ADR に含めない。
  検査は通知に依らず、通知は体験の改善にとどまる。
  頻度が高いと分かったら足す。
- 切り替えた後は `/` へ戻す。
  切り替え前の画面には戻さない。
  切り替え先で意味があるか分からないためである。
- ADR-126 の「テナントの選択は、成功して応答を失うと、再送が 422 か 401 になる」は、選び直しでは 204 になる。
  最初の選択は、セッションの ID が変わるので 401 のままである。
  自動で再試行しない決定は変えない。

## Alternatives Considered

### 選択肢1: ログインし直しのまま、サイドバーに「テナントを切り替える」を置く

- **Description**：押すとログアウトし、再ログインして `/tenants` で選ぶ。
- **Pros**：API と ADR を変えない。
- **Cons**：切り替えのたびに IdP で認証し直す。
  #932 の目的を満たさない。

### 選択肢2: 選び直しだけ許し、照合しない

- **Description**：422 を外すだけにする。
- **Pros**：変更が最小である。
- **Cons**：他のタブの古い画面、1 回目のクリック、自動の再試行の 3 経路で、別のテナントへ書き込みうる。
  `lockNo` も止めない。

### 選択肢3: テナントを URL のパスに入れる

- **Description**：`/api/v1/tenants/{tenantId}/...` と `/t/{tenantId}/...` にし、filter がパスのテナントを所属で確かめて束縛する。
- **Pros**：他のタブの問題が構造で消える。
  タブごとに別のテナントを同時に操作できる。
  `TenantSession` と選ぶ API が要らなくなる。
- **Cons**：#369 の「パスの値は使わない」と、ADR-101 の権限をセッションに組み立てる核を覆す。
  全 operation のパスが変わり、契約が MAJOR になり、戻しにくい。
  同時に別のテナントを操作したい要望が出たときの次の手として残す。

### 選択肢4: header でテナントを選ばせる（ADR-101 の選択肢 2）

- **Description**：`X-Tenant-Id` を毎回送り、サーバーが所属を確かめて、その値で処理する。
- **Pros**：選び直しの API が要らない。
  タブごとに別のテナントを操作できる。
- **Cons**：header の値が束縛に届く。
  確かめ忘れた 1 つの API が別のテナントへの操作になる。
  この ADR は、値を比べるだけで束縛に届かない構造にする。

### 選択肢5: タブごとに選択を束縛する、またはテナントごとにセッションを分ける

- **Description**：タブの識別子（`sessionStorage`）から選んだテナントを引く対応をセッションに持つ。
  またはテナントごとのサブドメインで Cookie を分ける。
- **Pros**：タブごとに別のテナントを選べる。
- **Cons**：前者は、認証の権限だけが正本という前提を崩し、並行する書き戻しで更新が消え、タブの複製で識別子が複写される。
  後者は、Cookie が `__Host-`（`Path=/`、`Domain` なし）に固定なのでパスで分けられず、OIDC の戻り先がテナントごとに要る。

### 選択肢6: 選択の世代の番号を前提条件にする

- **Description**：切り替えるたびにセッションの世代を進め、SPA が世代を送る。
- **Pros**：X から Y、Y から X と戻ったときも、前の画面を確実に拒否できる。
- **Cons**：セッションに新しい状態が増え、書き戻しの競合の対象が増える。
  タブが見ているテナントと選択中のテナントが同じなら、実行して構わず、拒否する理由がない。

### 選択肢7: フロントエンドだけで、他のタブへ通知して読み直させる

- **Description**：`BroadcastChannel` か `storage` イベントで、切り替えたタブが他のタブに知らせる。
- **Pros**：サーバーを変えない。
- **Cons**：通知は非同期で、凍結または破棄されたタブに届かない。
  サーバーが拒否しないので、守りにならない。
  体験を良くする補助として、後から足せる。

### 選択肢8: 更新系だけを守り、読み取りの照合をしない

- **Description**：GET の照合を持たない。
- **Pros**：守る範囲が最小である。
- **Cons**：古いタブの再取得が照合されず、画面の本体は X のまま、サイドバーだけ Y になる食い違いが続く。
  読み取りを任意の照合にすれば、header のない GET を壊さずに、再取得で古さに気づける。

### 選択肢9: header を任意にする

- **Description**：更新系も、あれば照合し、なければ通す。
- **Pros**：header のないクライアントを変えない。
- **Cons**：SPA の付け忘れや綴りの誤りで、保護が黙って外れる。
  守る相手の SPA が付ける約束は、機械で強制できる。

### 選択肢10: 失敗を 409 か 412 にする

- **Description**：不一致を 409 か 412 で返す。
- **Pros**：競合や前提条件の失敗を意味する status に近い。
- **Cons**：409 は SPA が `lockNo` の競合の通知として扱う。
  412 は `status-codes.md` が使わないと決めている。

## References

- [issue #932](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/932)
- [ADR-101](ADR-101-keep-tenants-and-roles-in-app-database.md)、[ADR-105](ADR-105-bind-tenant-to-request-and-event-context.md)、[ADR-107](ADR-107-isolate-tenants-with-rls-set-per-transaction.md)、[ADR-126](ADR-126-require-idempotency-key-on-all-non-safe-business-apis.md)、[ADR-135](ADR-135-add-absolute-session-lifetime-and-explicit-idle-timeout.md)
- `docs/web-api/authentication-and-session.md`、`docs/web-api/status-codes.md`、`docs/web-api/versioning.md`

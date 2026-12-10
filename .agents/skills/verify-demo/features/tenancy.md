# テナントの選択と所属の管理

利用者はログインの後に、所属するテナントから 1 つを選び、選んだテナントで操作する。
サイドバーの上部には選んだテナントの名前、メニューには「メンバー管理」のリンクが出る（狭い画面ではメニューの開閉ボタンでサイドバーを開く）。
所属の管理（`/members`）は、選んだテナントの管理者だけが開け、一般の所属では「権限がありません」の画面になる。

## Sub-features

- `tenancy-current`：テナントを選ぶと `/` へ戻り、サイドバーの上部にテナントの名前が出る。`GET /api/v1/current-tenant` も同じ名前を返す。
- `tenancy-members-forbidden`：一般の所属（`test-user`）で「メンバー管理」を押すと、`/members` に「権限がありません」の見出しが出る。
- `tenancy-switch`：サイドバー上部の今のテナントを押し、メニューの別のテナントを選ぶと、文書が `/` で読み直され、サイドバーの名前と `GET /api/v1/current-tenant` が切り替え先になる。
  ログインし直しは要らない。
- `tenancy-stale-tab`：同じブラウザの別のタブが切り替えた後、古いタブの API の要求は `/problems/tenant-mismatch` の 403 になり、`/tenant-changed` の画面へ移る。
  この journey は 1 つのタブだけなので、`frontend/apps/web/e2e/specs/tenant-switch.spec.ts` が確かめる。

## How to get to it (user POV)

- 所属が 2 つ以上ある利用者がログインした後に出る `/tenants` の画面で、テナントのボタンを押す（所属が 1 つだけなら自動で選ばれ、`/` へ着く。`test-user` は 2 つ持つ）。
- 認証済みの画面のサイドバーの「メンバー管理」リンクを押す。
- ブラウザで `/tenants` を開き直す。
- サイドバー上部のテナントの名前を押し、メニューから別のテナントを選ぶ（所属が 2 つ以上のときだけメニューになる）。

## Driving it with drive.mjs

Preconditions:

- `stack.sh doctor` がすべて OK である。
- `test-user` はサンプル商事とサンプル物産に一般（`MEMBER`）で所属する（backend の `TenancySeeds`）。
  管理者（`test-admin`）はサンプル商事だけに所属し、`drive.mjs` はこの利用者でログインしない。

`node .kiro/skills/verify-demo/scripts/drive.mjs .kiro/skills/verify-demo/journeys/tenancy.mjs` が、次を順に実行する。

- **今のテナント（`tenancy-current`）。**
  `drive.mjs` のログインが `/tenants` でサンプル商事を押した後、サイドバーの上部に「サンプル商事」が見え、`GET /api/v1/current-tenant` の `tenantName` がサンプル商事になる。
- **所属の管理の拒否（`tenancy-members-forbidden`）。**
  「メンバー管理」を押すと、URL が `webOrigin` の `/members` になり、`heading`（level 1、「権限がありません」）が見える。
  `network.log` に `GET /api/v1/current-tenant/members 403` が残る。
- **テナントの切り替え（`tenancy-switch`）。**
  `screensOf(page).tenants` の `goto()` で `/tenants` を開き、見出し「テナントを選んでください」と「サンプル商事」のボタンが見えることを確かめて `step` する。
  `webOrigin` を開き、サイドバー上部の「サンプル商事」のボタンを押して、メニューに「サンプル物産」が出ることを見る。
  「サンプル物産」を選ぶと、URL は `webOrigin` の `/` になり、読み直した後のサイドバーの今のテナントのボタンが「サンプル物産」になって、`GET /api/v1/current-tenant` の `tenantName` はサンプル物産になる。
  `network.log` に `PUT /api/v1/current-tenant 204` が残る。

## Gotchas

- 選んだテナントは backend のセッションに残り、DB の行を変えない。
  `drive.mjs` は実行ごとに新しいブラウザでログインし直すので、前の実行の選択を引き継がない。
  この journey は最後にサンプル物産へ切り替えるが、次の実行は新しいブラウザでログインし直すので、サンプル商事から始まる。
- テナントを選ぶ操作は、成功すると文書を読み直して `/` へ移る（`frontend/apps/web/src/features/tenancy/hooks/use-tenant-selection.ts` の `switchesTenant` を、`frontend/packages/api/src/tenant-change-redirect.ts` が受ける）。
  押した直後の画面ではなく、`/` の画面を証拠にする。
- 所属の表と役割の変更は、管理者でログインしないと画面に出ない。
  E2E は一覧の API を置き換えて表を検査する（`frontend/apps/web/e2e/support/screens.ts` の「メンバーの表」）。

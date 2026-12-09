# テナントの選択と所属の管理

利用者はログインの後に、所属するテナントから 1 つを選び、選んだテナントで操作する。
サイドバーの上部には選んだテナントの名前、メニューには「メンバー管理」のリンクが出る（狭い画面ではメニューの開閉ボタンでサイドバーを開く）。
所属の管理（`/members`）は、選んだテナントの管理者だけが開け、一般の所属では「権限がありません」の画面になる。

## Sub-features

- `tenancy-current`：テナントを選ぶと `/` へ戻り、サイドバーの上部にテナントの名前が出る。`GET /api/v1/current-tenant` も同じ名前を返す。
- `tenancy-members-forbidden`：一般の所属（`test-user`）で「メンバー管理」を押すと、`/members` に「権限がありません」の見出しが出る。
- `tenancy-reselect-rejected`：選んだ後に `/tenants` で別のテナントを押すと、backend の title「テナントはすでに選ばれています」が出て `/tenants` に残り、`GET /api/v1/current-tenant` は前のテナントのままである。
  切り替えるには、ログアウトしてからログインし直す。

## How to get to it (user POV)

- 所属が 2 つ以上ある利用者がログインした後に出る `/tenants` の画面で、テナントのボタンを押す（所属が 1 つだけなら自動で選ばれ、`/` へ着く。`test-user` は 2 つ持つ）。
- 認証済みの画面のサイドバーの「メンバー管理」リンクを押す。
- ブラウザで `/tenants` を開き直す。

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
- **選び直しの拒否（`tenancy-reselect-rejected`）。**
  `screensOf(page).tenants` の `goto()` で `/tenants` を開き、見出し「テナントを選んでください」と「サンプル商事」のボタンが見えることを確かめて `step` し、「サンプル物産」を押す。
  `status` の領域に「テナントはすでに選ばれています」が出て、URL は `webOrigin` の `/tenants` のままになり、`GET /api/v1/current-tenant` の `tenantName` はサンプル商事のままである。
  `network.log` に、拒否された `PUT /api/v1/current-tenant 422` が残る。

## Gotchas

- 選んだテナントは backend のセッションに残り、DB の行を変えない。
  `drive.mjs` は実行ごとに新しいブラウザでログインし直すので、前の実行の選択を引き継がない。
  同じセッションでテナントを選べるのは 1 回だけなので、別のテナントの画面を確かめる journey は、ログアウトしてからログインし直す。
- テナントを選ぶ操作は、成功すると文書を読み直して `/` へ移る（`frontend/apps/web/src/features/tenancy/pages/tenants-page.tsx`）。
  押した直後の画面ではなく、`/` の画面を証拠にする。
- 所属の表と役割の変更は、管理者でログインしないと画面に出ない。
  E2E は一覧の API を置き換えて表を検査する（`frontend/apps/web/e2e/support/screens.ts` の「メンバーの表」）。

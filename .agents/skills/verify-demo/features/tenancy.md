# テナントの選択と所属の管理

利用者はログインの後に、所属するテナントから 1 つを選び、選んだテナントで操作する。
画面の上部には選んだテナントの名前と「所属を管理する」のリンクが出る。
所属の管理（`/members`）は、選んだテナントの管理者だけが開け、一般の所属では「権限がありません」の画面になる。

## Sub-features

- `tenancy-current`：テナントを選ぶと `/` へ戻り、画面の上部に「テナント：<名前>」が出る。`GET /api/v1/current-tenant` も同じ名前を返す。
- `tenancy-members-forbidden`：一般の所属（`test-user`）で「所属を管理する」を押すと、`/members` に「権限がありません」の見出しが出る。
- `tenancy-switch`：`/tenants` で別のテナントを選ぶと `/` へ戻り、画面の上部と `GET /api/v1/current-tenant` が新しいテナントを示す。

## How to get to it (user POV)

- ログインの後に出る `/tenants` の画面で、テナントのボタンを押す。
- 認証済みの画面の上部の「所属を管理する」リンクを押す。
- ブラウザで `/tenants` を開き直す。

## Driving it with drive.mjs

Preconditions:

- `stack.sh doctor` がすべて OK である。
- `test-user` はサンプル商事とサンプル物産に一般（`MEMBER`）で所属する（backend の `TenancySeeds`）。
  管理者（`test-admin`）はサンプル商事だけに所属し、`drive.mjs` はこの利用者でログインしない。

`node .kiro/skills/verify-demo/scripts/drive.mjs .kiro/skills/verify-demo/journeys/tenancy.mjs` が、次を順に実行する。

- **今のテナント（`tenancy-current`）。**
  自動のログインがサンプル商事を選んだ後、「テナント：サンプル商事」が見え、`GET /api/v1/current-tenant` の `tenantName` がサンプル商事になる。
- **所属の管理の拒否（`tenancy-members-forbidden`）。**
  「所属を管理する」を押すと、URL が `webOrigin` の `/members` になり、`heading`（level 1、「権限がありません」）が見える。
  `network.log` に `GET /api/v1/current-tenant/members 403` が残る。
- **テナントの切り替え（`tenancy-switch`）。**
  `screensOf(page).tenants` の `goto()` で `/tenants` を開き、「サンプル物産」を押す。
  URL が `webOrigin` の `/` になり、「テナント：サンプル物産」が見え、`GET /api/v1/current-tenant` の `tenantName` がサンプル物産になる。
  `network.log` に `PUT /api/v1/current-tenant 204` が残る。

## Gotchas

- 選んだテナントは backend のセッションに残り、DB の行を変えない。
  `drive.mjs` は実行ごとに新しいブラウザでログインし直すので、前の実行の選択を引き継がない。
- テナントを選ぶ操作は、成功すると文書を読み直して `/` へ移る（`frontend/apps/web/src/features/tenancy/pages/tenants-page.tsx`）。
  押した直後の画面ではなく、`/` の画面を証拠にする。
- 所属の表と役割の変更は、管理者でログインしないと画面に出ない。
  E2E は一覧の API を置き換えて表を検査する（`frontend/apps/web/e2e/support/screens.ts` の「メンバーの表」）。

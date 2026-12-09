# ヘッダーのパンくず

認証済みの画面のヘッダーは、開閉ボタンの右に縦線とパンくずを出す。
パンくずは、今の画面の名前を route から決める。
現在の画面は `aria-current="page"` を持ち、リンクにしない。

## Sub-features

- `breadcrumb-current`：ホーム（`/`）、メンバー管理（`/members`）、テナントの選択（`/tenants`）で、ヘッダーのパンくずに今の画面の名前が現在の画面として出る。
- `breadcrumb-follows-navigation`：サイドバーのリンクで別の画面へ移ると、パンくずも移った先の画面の名前に変わる。
- `breadcrumb-narrow`：狭い画面でも、現在の画面の名前が出る。

## How to get to it (user POV)

- ログインの後の `/` のヘッダーを見る。
- サイドバーの「メンバー管理」を押す。
- ブラウザで `/tenants` を開く。

## Driving it with drive.mjs

Preconditions:

- `stack.sh doctor` がすべて OK である。
- `drive.mjs` が `test-user`（サンプル商事に一般で所属）でログインした後の `/` から始める。

`node .kiro/skills/verify-demo/scripts/drive.mjs .kiro/skills/verify-demo/journeys/breadcrumb.mjs` が、次を順に実行する。

- **ホーム（`breadcrumb-current`）。**
  `banner` の中に、名前が「現在位置」の `navigation` があり、「ホーム」が `aria-current="page"` を持つ。
  `banner` の中に縦の `separator` が 1 本あり、パンくずの中に `link` はない。
- **移動への追従（`breadcrumb-follows-navigation`）。**
  サイドバーの「メンバー管理」を押すと、URL が `webOrigin` の `/members` になり、パンくずは「メンバー管理」だけが現在の画面になる。
  一般の所属では本文が「権限がありません」の画面になるが、パンくずは残る。
- **テナントの選択（`breadcrumb-current`）。**
  `screensOf(page).tenants` の `goto()` で `/tenants` を開くと、パンくずは「テナントを選ぶ」になる。
- **狭い画面（`breadcrumb-narrow`）。**
  viewport を 390 × 844 にして `/` を開き直し、現在の画面の名前が見え、ヘッダーが横にあふれない（`scrollWidth` が `clientWidth` を超えない）。

## Gotchas

- 今の route には上位の項目を持つ画面がないので、上位のリンクと、狭い画面で上位の項目を隠す動きは、この journey では確かめられない。
  `frontend/apps/web/src/components/app-breadcrumb.test.tsx` がテスト用の route の木で確かめる。
- 画面の名前とページの見出しは同じとは限らない（`/members` のパンくずは「メンバー管理」で、画面の見出しは「所属の管理」）。
- ヘッダーを描画した直後は、テナントの確認が済むまで `/` の本文が出ない。パンくずは `banner` の中で `navigation` が見えるまで待つ。

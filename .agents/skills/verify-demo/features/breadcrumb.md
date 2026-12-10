# ヘッダーのパンくず

認証済みの画面のヘッダーは、開閉ボタンの右に縦線とパンくずを出す。
パンくずは「アプリ名 > 画面の名前」の形で、アプリ名はホーム（`/`）へのリンク、画面の名前は現在の画面（`aria-current="page"`、リンクにしない）である。
ホームは、アプリ名だけが現在の画面になる。
狭い画面では、アプリ名と区切りを隠し、現在の画面だけを出す。

## Sub-features

- `breadcrumb-current`：ホーム（`/`）、メンバー管理（`/members`）、テナントの選択（`/tenants`）で、現在の画面の名前が出る。
- `breadcrumb-app-link`：広い画面で、アプリ名がホームへのリンクとして出て、押すとホームへ移る。
- `breadcrumb-narrow`：狭い画面（`viewport=390x844`）で、アプリ名のリンクが隠れ、現在の画面だけが出る。ヘッダーは横にあふれない。

## How to get to it (user POV)

- ログインの後の `/` のヘッダーを見る。
- サイドバーの「メンバー管理」を押す（狭い画面では、先にメニューの開閉ボタンでサイドバーを開く）。
- ブラウザで `/tenants` を開く。

## Driving it with drive.mjs

Preconditions:

- `stack.sh doctor` がすべて OK である。
- `drive.mjs` が `test-user`（サンプル商事に一般で所属）でログインした後の `/` から始める。

次の 2 つを実行する。
1 つ目は広い画面（既定の 1280x900）、2 つ目は狭い画面である。
journey は viewport の幅を読み、アプリ名のリンクと区切りが、広い画面では見え、狭い画面では隠れることを確かめる。

```bash
node .kiro/skills/verify-demo/scripts/drive.mjs .kiro/skills/verify-demo/journeys/breadcrumb.mjs
node .kiro/skills/verify-demo/scripts/drive.mjs .kiro/skills/verify-demo/journeys/breadcrumb.mjs viewport=390x844
```

- **ホーム（`breadcrumb-current`）。**
  `banner` の中に縦の `separator` が 1 本あり、名前が「現在位置」の `navigation` で「デモアプリケーション」が `aria-current="page"` を持つ。
  パンくずの中に、隠れたものを含めて、リンクも区切りもない。
- **メンバー管理（`breadcrumb-current`、`breadcrumb-app-link`、`breadcrumb-narrow`）。**
  `page.goto` で `/members` を開くと、現在の画面が「メンバー管理」になり、「デモアプリケーション」のリンク（`href` は `/`、`aria-current` なし）と区切りがそれぞれ 1 つある。
  一般の所属では本文が「権限がありません」の画面になるが、パンくずは残る。
  ヘッダーは横にあふれない（`scrollWidth` が `clientWidth` を超えない）。
- **アプリ名のリンク（`breadcrumb-app-link`、広い画面だけ）。**
  リンクを押すと、`webOrigin` の `/` へ移り、アプリ名だけが現在の画面になる。
- **テナントの選択（`breadcrumb-current`）。**
  `screensOf(page).tenants` の `goto()` で `/tenants` を開くと、現在の画面が「テナントを選ぶ」になり、メンバー管理と同じ形でアプリ名のリンクがある。

## Gotchas

- 今の route では、アプリ名より下に上位の項目を持つ画面がない。
  3 段以上の項目は `frontend/apps/web/src/components/app-breadcrumb.test.tsx` がテスト用の route の木で確かめる。
- 画面の名前とページの見出しは同じとは限らない（`/members` のパンくずは「メンバー管理」で、画面の見出しは「所属の管理」）。
- 狭い画面では、サイドバーの「メンバー管理」のリンクは開閉ボタンの先のシートにある。journey は `page.goto` で移るので、開閉ボタンを使わない。
- ヘッダーを描画した直後は、テナントの確認が済むまで `/` の本文が出ない。パンくずは `banner` の中で `navigation` が見えるまで待つ。
- `/tenants` のアプリ名のリンクは、テナントを選ぶ前は `/` へ移れず、`/tenants` へ戻される。リンクは `href` と見え方だけを確かめ、押さない。

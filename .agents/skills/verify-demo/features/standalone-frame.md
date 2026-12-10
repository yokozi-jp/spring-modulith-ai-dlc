# アプリシェルの外の画面のヘッダーとフッター

ログアウト後、ログイン失敗、セッション切れ、別のタブでのテナント変更の画面と、どの route にも一致しない URL の画面には、サイドバーとパンくずがない。
この画面の上にはアプリ名と配色の切替のヘッダー、下には著作権表示のフッターが出る。

## Sub-features

- `frame-screens`：`/logged-out`、`/login-failed`、`/session-expired`、`/tenant-changed`、`/no-such-page` のそれぞれで、banner にアプリ名、contentinfo に著作権表示が出て、サイドバーの開閉ボタンと navigation が出ない。見出しは `main` の中にある。
- `frame-theme`：ヘッダーの右端のボタンで配色が切り替わる。
- `frame-narrow`：狭い画面（`viewport=390x844`）でも横にあふれない。

## How to get to it (user POV)

- 「ログアウトしました」の画面（サイドバーの利用者のメニューの「ログアウト」の後）。
- ログインの失敗、セッションの期限切れ、別のタブでのテナントの切り替えで移る画面。
- 存在しない URL を開く。

## Driving it with drive.mjs

Preconditions:

- `stack.sh doctor` がすべて OK である。
- journey は `export const login = false` を宣言し、ログインせずに各 URL を直接開く。
  どの画面も API を呼ばないので、未認証で開ける。

```bash
node .kiro/skills/verify-demo/scripts/drive.mjs .kiro/skills/verify-demo/journeys/standalone-frame.mjs
node .kiro/skills/verify-demo/scripts/drive.mjs .kiro/skills/verify-demo/journeys/standalone-frame.mjs viewport=390x844
```

- **各画面（`frame-screens`、`frame-narrow`）。**
  5 つの URL を順に開く。
  それぞれで `main` の `heading`（level 1）、`banner` の「デモアプリケーション」、`contentinfo` の「Copyright」が見え、`navigation` と「メニューを開閉する」が 0 件で、横にあふれない。
- **配色（`frame-theme`）。**
  `/logged-out` で「ダークモードに切り替える」を押すと、ボタンが「ライトモードに切り替える」に替わり、`<html>` の class が `dark` だけになる。

## Gotchas

- `/tenant-changed` は、ログインなしで開くと API を呼ばずに画面を出す。ログインの有無で見え方は変わらない。
- `/no-such-page` の 404 は、`/_authenticated` の match がないので枠で包まれる。ログイン済みで `/members/foo` を開くと、アプリシェルの中に出て、この枠は付かない。

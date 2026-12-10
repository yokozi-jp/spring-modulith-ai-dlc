# 配色の切替

認証済みの画面のヘッダーの右端に、配色を切り替えるアイコンのボタンが出る。
選ぶ前は OS の配色に従い、押すと今の表示の逆（ライトならダーク）へ切り替わる。
選んだ配色は `localStorage` の `theme` に保存し、再読み込みの後も、OS の設定より優先する。
ボタンの名前は、押して切り替わる先を表す（「ダークモードに切り替える」、「ライトモードに切り替える」）。

## Sub-features

- `theme-toggle`：ボタンを押すと、`<html>` の class が `light` と `dark` の間で替わり、画面の背景色が変わる。
- `theme-persist`：選んだ配色が `localStorage` の `theme` に残り、再読み込みと別の画面でも保たれる。
- `theme-narrow`：狭い画面（`viewport=390x844`）でも、ボタンがヘッダーに見え、横にあふれない。

## How to get to it (user POV)

- ログインの後の画面のヘッダーの右端のボタンを押す。

## Driving it with drive.mjs

Preconditions:

- `stack.sh doctor` がすべて OK である。
- `drive.mjs` が `test-user` でログインした後の `/` から始める。
  Chromium の OS の配色は既定のライトで、`theme` は未保存である。

次の 2 つを実行する。
1 つ目は広い画面（既定の 1280x900）、2 つ目は狭い画面である。

```bash
node .kiro/skills/verify-demo/scripts/drive.mjs .kiro/skills/verify-demo/journeys/theme.mjs
node .kiro/skills/verify-demo/scripts/drive.mjs .kiro/skills/verify-demo/journeys/theme.mjs viewport=390x844
```

- **ライトの表示（`theme-toggle`）。**
  `<html>` の class が `light` だけで、`theme` は未保存である。
- **ダークへ切り替える（`theme-toggle`、`theme-persist`）。**
  「ダークモードに切り替える」を押すと、ボタンの名前が「ライトモードに切り替える」に替わり、class が `dark` だけになり、`body` の背景色が変わり、`theme` が `dark` になる。
- **再読み込み（`theme-persist`）。**
  再読み込みの後も class が `dark` で、背景色は同じである。
- **別の画面（`theme-persist`）。**
  `screensOf(page).tenants` の `goto()` で `/tenants` を開いても `dark` のままである。
- **ライトへ戻す（`theme-toggle`）。**
  押すと class が `light`、`theme` が `light` になり、背景色は最初のライトと同じである。
- **横幅（`theme-narrow`）。**
  どの状態でも `scrollWidth` が `clientWidth` を超えない。

## Gotchas

- 保存の確認は `localStorage` を読む `page.evaluate` で行う。API はない。
- ボタンは `transition-all` で色が移る。切り替えた直後の screenshot はボタンの色が途中で、ダークでは文字がほぼ見えない。journey は `document.getAnimations()` が空になるまで待ってから撮る。
- ログアウトしても `theme` は消えない。配色は利用者ごとでなくブラウザごとの設定である。
- 配色を選んだあとの別の journey は、ダークのまま始まることがある。journey の最後でライトに戻す。

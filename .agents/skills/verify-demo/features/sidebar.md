# サイドバーのアイコンの帯

デスクトップでサイドバーを閉じると、幅 3rem（48px）のアイコンだけの帯が残る。
帯のメニューのアイコンは、ポインタを置くか focus すると、右に項目名のツールチップを出す。
サイドバーの縁（`SidebarRail`）を押しても開閉できる。
狭い画面は、シートで開閉する。

## Sub-features

- `sidebar-icon-strip`：開閉ボタンでサイドバーを閉じると、幅 48px の帯になり、テナント名の文字は幅 1px 以下に畳まれて見えなくなるが、メニューのリンクは見える。
- `sidebar-tooltip`：帯のメニューのリンクへキーボードで届き、focus と hover で項目名のツールチップが出る。
- `sidebar-rail`：縁のボタンで、帯を幅 256px に開き直せる。
- `sidebar-mobile-sheet`：狭い画面では縁を出さず、開閉ボタンでシートが開く。

## How to get to it (user POV)

- ログインの後の `/` の「メニューを開閉する」ボタンを押す。
- 閉じた帯のメニューのアイコンへ Tab で進む、またはポインタを置く。
- サイドバーの縁を押す。
- 幅 390px の画面で「メニューを開閉する」ボタンを押す。

## Driving it with drive.mjs

Preconditions:

- `stack.sh doctor` がすべて OK である。
- `drive.mjs` が `test-user`（サンプル商事に一般で所属）でログインした後の `/` から始める。
  viewport はデスクトップの幅である。

`node .kiro/skills/verify-demo/scripts/drive.mjs .kiro/skills/verify-demo/journeys/sidebar.mjs` が、次を順に実行する。

- **開いた状態。**
  サイドバーの幅が 256px で、「サンプル商事」と「メンバー管理」の文字が見える。
- **帯（`sidebar-icon-strip`）。**
  「メニューを開閉する」を押すと、`aria-expanded` が `false` になり、幅が 48px になる。
  「サンプル商事」の文字は幅 1px 以下に畳まれ、「メンバー管理」のリンクは見える。
  `test-user` は所属が 2 つあるのでテナント名は切り替えのボタンの中にあり、`overflow-hidden` で幅 0 に切れる。
  所属が 1 つの利用者では `sr-only` で幅 1px になる（`SidebarIdentity`）。
- **ツールチップ（`sidebar-tooltip`）。**
  Shift+Tab を 2 回押すと、「メンバー管理」のリンクが focus を持ち、「メンバー管理」の文字がページに 2 つ（リンクの中とツールチップ）ある。
  ポインタを置いても同じ。
- **縁（`sidebar-rail`）。**
  「メニューの幅を切り替える」を押すと、幅が 256px に戻り、`aria-expanded` が `true` になる。
- **狭い画面（`sidebar-mobile-sheet`）。**
  viewport を 390 × 844 にして `/` を開き直すと、縁のボタンは見えない。
  「メニューを開閉する」を押すと、名前が「メニュー」のダイアログに「メンバー管理」のリンクが出る。

## Gotchas

- 閉じた帯で開閉ボタンから Shift+Tab を押すと、先に利用者のメニューを開くボタン、次にメニューのリンクへ届く。縁のボタンは `tabIndex={-1}` で Tab の順に入らない。
- ツールチップは `aria-hidden` で、役割を持たない。文字の数で確かめる（リンクの中の文字と、ツールチップの文字）。
- 利用者のメニューを開くボタンは、帯ではアバターだけを見せ、名前とメールアドレスは見えない（読み上げには残る）。

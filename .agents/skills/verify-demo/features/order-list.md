# 注文の一覧と絞り込み

利用者は「注文」の画面で注文の一覧（客先注文番号、状態、合計金額）を見て、状態（下書き、確定済み、取消済み）で絞り込み、各注文の詳細を開く。

## Sub-features

- `list-all`：`/orders` が代表の注文 `SEED-C01` から `SEED-C06` と、検証で作った注文を表示する。
- `list-filter`：「状態で絞り込む」のリンクで一覧を絞り、選んだリンクだけに `aria-current="page"` が付く。
- `list-empty`：該当する注文がないとき、「該当する注文はありません。」を出す。この検証スタックでは確かめない（`Gotchas`）。
- `list-detail`：「`<客先注文番号>` の詳細」のリンクで、詳細の画面（見出し「注文 `<客先注文番号>`」）を開く。

## How to get to it (user POV)

- ブラウザで `/orders` を開く。
- 詳細の画面の「注文の一覧へ戻る」を押す。
- 絞り込みの状態は、URL の `?status=DRAFT`、`?status=CONFIRMED`、`?status=CANCELLED` でも開ける。

## Driving it with drive.mjs

Preconditions:

- `stack.sh doctor` がすべて OK である（代表の注文 `SEED-C01` から `SEED-C06` がある）。

`node .kiro/skills/verify-demo/scripts/drive.mjs .kiro/skills/verify-demo/journeys/order-list.mjs` が、`list-empty` を除く次の手順を実行する。

- **一覧（`list-all`）。**
  `page.goto("/orders")` で開く。
  `heading`（level 1、「注文」）が見え、`link`「SEED-C01 の詳細」から「SEED-C06 の詳細」が見える。
  `step("all")` で残す。
- **絞り込み（`list-filter`）。**
  `page.getByRole("navigation", { name: "状態で絞り込む" }).getByRole("link", { name: "確定済み" }).click()` で押す。
  URL が `?status=CONFIRMED` になり、「確定済み」のリンクが `aria-current="page"` を持つ。
  代表の注文のうち「SEED-C03 の詳細」「SEED-C05 の詳細」「SEED-C06 の詳細」が見え、「SEED-C01 の詳細」は見えない。
  「下書き」と「取消済み」でも同じく確かめる。
  画面の行数を、同じ時点の `sql("select count(*) from ordering.t_order where order_status_typ = 'CONFIRMED'")` と比べる。
- **詳細（`list-detail`）。**
  絞り込みの「すべて」を押して `/orders` に戻し、「SEED-C03 の詳細」を押す。
  `heading`「注文 SEED-C03」が見える。
  「注文の一覧へ戻る」で `/orders` に戻る。

## Gotchas

- 代表データはどの状態にも注文を持つため、`list-empty` はこの検証スタックで届かない。
  届かなかった入口として報告し、ほかの入口で確かめたことにしない。
  空の応答の返し方と、空の表示は、それぞれ backend の `OrderApiTest`（「該当がなければ空の items を返す」）と、frontend の `orders-page.test.tsx`（「0 件なら空の状態の文言と作成へのリンクを出す」）が確かめる。
- 同じスタックの journey が作った注文も一覧に出る。
  代表の注文以外の行があるのは正しい。
  行数で確かめるときは、同じ時点の `sql` の件数と比べる。
- 絞り込んだ一覧には、ほかの状態の代表の注文のリンクがない。
  絞り込みの後に別の状態の注文を開くときは、先に「すべて」を押す。
- 「すべて」のリンクは `status` がないときだけ選択中になる。
  `?status=` の空の値で開いたときの見え方は確かめていない。

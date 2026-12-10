---
name: verify-demo
description: デモアプリケーション（React の SPA と Spring Boot の backend、Keycloak のログイン、テナントの選択と所属）を、隔離した compose-test のスタックと Chromium で利用者と同じ経路から操作し、証拠を残す検証スキル。画面、API、ログイン、テナントに関わる変更を確かめるとき、不具合を再現するとき、Pull Request の Evidence を作るときに使う。
---

# デモアプリケーションの検証

利用者が触るのは `http://localhost:<web のポート>` の SPA である。
web のポートは、`stack.sh up` が取った slot で決まり、`up` の出力に出る（slot 0 は 5173。`docs/tooling/test-slots.md`）。
SPA は Vite preview の proxy を通して backend を同一オリジンで呼び（振り分ける path は `docs/frontend/build-and-delivery.md` の「配信点の条件」）、ログインは Keycloak の画面で行う。
検証は `task e2e` と同じ compose-test の e2e profile を起動したまま残し、Chromium で journey を 1 つずつ実行する。
E2E の規約の正文は `docs/e2e/testing-strategy.md` にあり、この skill は検証の手順だけを持つ。

ヘルパーは `.kiro/skills/verify-demo/scripts/` にある。
コマンドはリポジトリのルートで実行する。

## 前提

- Java（Corretto 25）、Docker、`task`、`vp` が入っている（`docs/local-env-setup/setup.md`）。
  migration とシーダーはホストの Gradle で動くので、Java がないと起動しない。
- `task test` と pre-push のフックは、同じ worktree でも同時に実行してよい。
  別の worktree の `task e2e`、`task scan-dast` とも同時に実行してよい。
  同じ worktree では `task e2e` と `task scan-dast` を同時に実行しない。どちらも `frontend/apps/web/dist` を作り直し、preview が配信中のビルドを壊す。
  実行ごとに空きの slot を取り、slot ごとに Compose project（`spring-modulith-test-<n>`）とポートが分かれる。
  空きがなければ待ち、待っている間は slot を持つ worktree を出力する。
- 別の worktree の検証スタックは操作しない。自分の slot は `build/verify/stack/slot.env` にあり、URL は `up` の出力に出る。

## Launch

```bash
.kiro/skills/verify-demo/scripts/stack.sh up
```

空きの slot を取って `build/verify/stack/slot.env` に残し、起動の手順を `task e2e-up` に任せ、`task e2e` と同じにする（`docs/e2e/testing-strategy.md` の「実行と後片付け」）。
テナントと所属は、`task e2e-up` が `task be-seed-tenancy` で入れる（journey と E2E は同じデータを読む）。
その後 Vite preview を自分の process group で起動し、preview が SPA を配信し、未認証の `/api/missing` が proxy から backend へ届いて 401 を返すまで待つ。
`検証スタックの準備ができました` が出たら使える。
初回は build で数分かかる。
tool call の時間切れに備え、`mkdir -p build/verify && nohup ... > build/verify/up.log 2>&1 &` で起動してログを待ってよい。
出力をパイプ（`| tail` など）に渡さない。
migration とシーダーが残す Gradle の daemon がパイプを開いたままにし、`up` が終わってもパイプの先が戻らない。

残った状態（`build/verify/stack/`）を見つけたら、理由を出して止まる。
`stack.sh down` を実行してから `up` をやり直す。
`task e2e-up` が失敗したときと、`up` が打ち切られたときも、`stack.sh down` で片付ける。

## Doctor

```bash
.kiro/skills/verify-demo/scripts/stack.sh doctor
```

読み取りだけをする（`build/verify/stack/slot.env` を読む）。
slot の Compose project のコンテナが `up` の記録と同じこと、自分の preview が生きていること、SPA の配信、backend の readiness、preview の proxy から backend への到達、Keycloak の issuer、WireMock の管理 API、ログインの後に選ぶテナント（サンプル商事）があることを確かめる。
起動した後に `backend`、`frontend`、`docker`、`openapi` のソースが変わっていれば FAIL にする。
古いビルドを検証しないよう、そのときは `down` と `up` をやり直す。
journey の前と、何かがおかしいと感じたときに最初に実行する。

## Drive

```bash
node .kiro/skills/verify-demo/scripts/drive.mjs .kiro/skills/verify-demo/journeys/tenancy.mjs [key=value ...]
```

`drive.mjs` は Chromium を起動し、Keycloak の画面から `.env.test` の `E2E_USERNAME`（`test-user`）でログインしてから journey を呼ぶ。
Playwright と E2E の補助（`frontend/apps/web/e2e/support/environment.ts` と、画面のクラス `frontend/apps/web/e2e/page-objects/tenants-page.ts`）は、そのまま import する。
`/collect` は E2E と同じく 202 で返す（compose-test に Collector がない）。

journey は ESM の 1 ファイルで、既定の export の関数が次を受け取る。

- **`page`、`context`**：ログイン済みの Playwright の page と context（`baseURL` は slot の web の origin）
- **`expect`**：`@playwright/test` の `expect`
- **`webOrigin`、`idpOrigin`**：slot の SPA の origin（`http://localhost:<web のポート>`）と Keycloak の origin（`http://127.0.0.1:<Keycloak のポート>`）。journey に 5173 や 8081 を書かない
- **`request`**：`@playwright/test` の `request`（`request.newContext({ baseURL })` で Cookie を共有しない要求を作る）
- **`step(label, page?)`**：その時点の screenshot と ARIA snapshot を `NN-<label>.png`、`NN-<label>.aria.yml` に残す
- **`screensOf(page)`**：その page の画面のクラス `{ tenants }`（`TenantsPage`）。別のタブには、そのタブの page を渡して作る。
  画面のクラスを `e2e/page-objects/` に足したら、ここにも足す
- **`sql(query, options?)`**：モジュールのロールで SQL を実行し、結果の文字列を返す（`sql.log` にも残す）
- **`login(page?)`**：Keycloak の画面からログインし、テナント選択でサンプル商事を選んでトップページへ戻る。`export const login = false` の journey は自動のログインを省く
- **`openSidebar(page?)`**：サイドバーが閉じていれば、メニューの開閉ボタンで開く。狭い幅のサイドバーはシートで、開くまで描画されないので、サイドバーを操作する前に呼ぶ
- **`viewport`**：その run の viewport（`{ width, height }`）。journey が幅で分岐するときに読む
- **`params`、`record(k, v)`**：コマンドラインの `key=value`、`result.json` の `records` に証拠の値を足す

journey は `viewport=390x844` でも通るように書く。
`viewport=<幅>x<高さ>`（例：`viewport=390x844`）を渡すと、journey をその幅で動かす（既定は 1280x900）。
run のディレクトリは `<UTC時刻>-<journey>-390x844` になり、PC の幅の run と混ざらない。
狭い幅では、サイドバーはメニューの開閉ボタンで開くシートになるので、サイドバーを操作する journey は、先に `openSidebar()` を呼ぶ。

`sql` は次のように使う。

- 接続はモジュールのロール `tenancy_module` で、`tenancy` を読める。
  アプリのロール `demo` は業務のスキーマを読めない（ADR-094）。
  ほかのモジュールの表を読む journey を足すときは、`drive.mjs` の `sql` のロールを、その表を読めるモジュールのロールにする。
- クエリは、ログインの後に選ぶサンプル商事のテナントを `app.current_tenant` に設定して流れる（ADR-107）。
  `drive.mjs` は `scripts/seeded-tenant.sql` でテナントを名前から引き、引けなければ journey の前に止まる。
- 値は第 2 引数のオブジェクトで渡し、クエリの中で `:'name'` と書く（例：`sql("select ... where public_id = :'tenantId'", { tenantId })`）。
  クエリの文字列に値を埋め込まない。
- 複数の列は `|` で区切った 1 つの文字列で返る（例：`サンプル商事|MEMBER`）。
- 読み取り専用のトランザクションにするのは誤操作の防止で、クエリの中で解除できる。
  更新の SQL を書かない。

操作の手順と handle は `features/` の各ファイルにあり、各ファイルの手順を実行する journey が `journeys/` にある。
変更に合わせて journey の確かめる内容を足すときは、`features/` の手順も同じ変更で直す。
journey がない機能を足すときは、`features/` に手順を書いてから `journeys/<機能>.mjs` を書く。
要素の探し方と待ち方は `docs/e2e/testing-strategy.md` の「書き方」に従う。

## Evidence

各実行は `build/verify/runs/<UTC時刻>-<journey>/` に次を残す（`build/` は Git から除外）。

- `NN-<label>.png` と `NN-<label>.aria.yml`：各操作の後の画面と構造
- `steps.log`、`network.log`（`/api/**` の method、path、status）、`console.log`、`sql.log`
- `trace.zip`：`cd frontend/apps/web && vp exec playwright show-trace <絶対パス>` で開く。
  Cookie を含むので外へ出さない。
- `result.json`：`passed` か `failed`、例外、`records`。
  失敗時は `failure.png` も残る。

証明の基準は次のとおり。

- 画面の操作で行う。
  `page.request` で API を直接呼ぶのは、前提の読み取り（所属するテナントの一覧など）と副作用の確認だけにする。
- 操作の前と後の状態を `step` で残す。
  最後の画面だけを証拠にしない。
- 画面の表示に加えて副作用を確かめる。
  行は `sql`、backend のセッションの状態は API の応答、backend のログは片付けで残るファイルで見る。
- 偽物は、E2E と同じものだけを使う（`docs/e2e/testing-strategy.md` の「外部システムの偽物」）。
- 失敗した journey を通すために手順を弱めない。
  前提が足りないときは失敗として報告し、理由を該当する `features/` の `Gotchas` に書く。

## Pull Request への画像の添付

UI を変える Pull Request では、変更した画面の screenshot を撮り、Pull Request の Evidence に貼る。
PC の幅（既定の 1280x900）とスマホの幅（`viewport=390x844`）の両方を撮る。
同じ journey を、幅を変えてもう一度動かす。

```bash
node .kiro/skills/verify-demo/scripts/drive.mjs .kiro/skills/verify-demo/journeys/<journey>.mjs
node .kiro/skills/verify-demo/scripts/drive.mjs .kiro/skills/verify-demo/journeys/<journey>.mjs viewport=390x844
```

journey が残した `NN-<label>.png` から、変更した画面を示すものだけを選ぶ。
`trace.zip` と `*.log` は Cookie や内部の値を含むので貼らない。

貼るには `gh pr edit --attach` を、リポジトリの中で実行する（外では `not a git repository` で失敗する）。
本文に `![代替テキスト](./<画像>)` を書いておくと、アップロードした URL に書き換わる。
`--body-file` は本文を置き換えるので、今の本文を取ってから参照を足す。

```bash
gh pr view <番号> --json body --jq .body > /tmp/body.md
# /tmp/body.md の Evidence に ![ホーム](./01-home.png) などを書き、画像を /tmp/body.md と同じ場所へ写す
gh pr edit <番号> --body-file /tmp/body.md --attach /tmp/01-home.png --attach /tmp/02-members.png
```

画像は GitHub へアップロードされ、Git には入らない。
`build/verify/` を Git の管理に入れない。
Pull Request を Draft で作ったあと、Ready for review にする前に貼る。

## Cleanup

```bash
.kiro/skills/verify-demo/scripts/stack.sh down
```

preview のログを `build/verify/logs/` に写し、自分が起動した preview の process group だけを止める。
PID の記録が今の起動のものでなければ、止めない。
slot の Compose project のコンテナが `up` の記録と同じときだけ、`task e2e-collect-logs` で backend のログを `build/verify/logs/` に書いてから `down --volumes --remove-orphans` で消す。
`up` が途中で打ち切られて記録がないときは、`build/verify/stack/` を作った後に作られたコンテナだけを、その起動のものとして消す。
記録と違うコンテナは、ほかの実行が立て直したものとみなして止めず、`build/verify/stack/` だけを消す。
ログに秘密の値かその形の文字列が入っていれば、片付けた後に失敗を返す。
`build/verify/runs/` と `build/verify/logs/` の証拠は消さない。
失敗した試行の後も毎回実行する。

`stack.sh` の片付けを変えたら、検証スタックを止めた状態で次を実行する。
古い PID の記録と、ほかの実行の compose-test を止めないことを確かめる。

```bash
.kiro/skills/verify-demo/scripts/stack-test.sh
```

## 機能の一覧

`features/README.md` を読み、確かめる機能のファイルを開く。
変更が機能の複数の入口に関わるときは、ファイルに載るすべての入口を確かめる。
アプリが変わったら `/maintain-verification-skill` で一覧を直す。

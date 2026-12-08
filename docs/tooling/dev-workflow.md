---
type: Runbook
title: 開発ワークフロー
description: 日常の開発で入口となるTaskを、作業場面ごとの実行順で示す手順書。
tags: [runbook, workflow, task-runner]
---

# 開発ワークフロー

場面に合う節の入口Taskを上から順に実行する。
個々の検査Taskの仕様は[Lintとテストのリファレンス](lint-and-test.md)、DBコマンドの影響範囲は[DB操作コマンドのリファレンス](../database/commands.md)を参照する。

## バックエンドを開発するとき

```bash
task dev
# コードを変更する
task check
```

`task check`は、バックエンドの静的解析の前に`task lint-session-sql`でセッションに状態を残すSQLがないことを、`task lint-db-clock`でDBの時計を読むSQLがないことを確かめる。

`task be-lint`のSpotlessは、mainから変えたファイルを全体で検査するため、変えていない既存の行の書式も違反になる。
`task be-format`を実行し、その出力を同じ変更に含める。

## フロントエンドを開発するとき

```bash
task fe-dev
# コードを変更する
task fe-check
```

`frontend/`の下の`package.json`、`infrastructure/package.json`、`frontend/pnpm-workspace.yaml`、`frontend/pnpm-lock.yaml`のどれかが変わったとき（ライブラリを追加、更新したときや、それを含む変更をpullしたとき）は、`task fe-dev`の前に`task fe-install`を実行する。

Dependabotの更新が`frontend/pnpm-lock.yaml`を変えずに来ると、CIの`pnpm install --frozen-lockfile`が`ERR_PNPM_OUTDATED_LOCKFILE`で落ちる。
そのbranchで`task fe-install`を実行し、`frontend/pnpm-lock.yaml`の差分をcommitしてpushする（[ADR-100](../adr/ADR-100-pin-shared-frontend-dependencies-in-pnpm-catalog.md)）。

部品や画面のstoryを確認するときは、`task fe-storybook`でStorybookの開発サーバーを起動する（[Storybook](../frontend/storybook.md)）。

パッケージのコマンドを直接実行するときは、`npx`ではなく`vp`を使う。
アプリのscript（`dev`、`build`、`test`、`e2e`、`orval`など）は、`frontend`で`vp run --filter @frontend/web <script>`として実行する。
アプリのテストのファイルを1つだけ実行するときと、アプリの依存のコマンドを実行するときは、`frontend/apps/web`で`vp test run <ファイル>`か`vp exec <コマンド>`を実行する。
`frontend/package.json`と`frontend/apps/web/package.json`の`devEngines`がpnpmを指定しているため、`npx`はnpmとして拒否される。

## 作業の途中にテストを流すとき

作業の途中は、変えたクラスとファイルのテストだけを流す。バックエンドの全体のテストはpre-pushでは流れず、Backend CIが流す（[ADR-128](../adr/ADR-128-run-backend-tests-in-ci-not-in-pre-push.md)）。
`task be-test`のGradleの`test`は、テストのクラスパスが1バイトでも変わると全クラスを流し直す。
コードを直すたびに`task be-test`を流すと、毎回約110秒かかる。
build cacheが当たるのはバイトコードが変わらないときだけである。

```bash
# backend：変えたクラスのテスト
cd backend && ./gradlew test --tests '<クラス>'
# backend：まとまったら、そのモジュールのパッケージ
cd backend && ./gradlew test --tests 'com.example.demo.<module>.*'
# frontend：変えたテストのファイル
cd frontend/apps/web && vp test run <ファイル>
# frontend：変えたソースを import するテスト
cd frontend/apps/web && vp test related --run <ソース>
```

`--tests`で流したときは、カバレッジの検証とOpenAPIの書き出しをしない。
この2つは`task be-test`か`./gradlew check`で確かめる。

Kiro Web（8コア）で測った所要時間は次のとおりである（各3回）。

- **backendの全体**（977ケース）：`task be-test`と同じGradleの呼び出しで109から122秒
- **`@ApplicationModuleTest`の1クラス**：`./gradlew test --tests '*ConfirmOrderCommandHandlerTest'`で27から28秒
- **1モジュールのパッケージ**（6クラス、54ケース）：`./gradlew test --tests 'com.example.demo.ordering.*'`で40から41秒
- **frontendの全体**：`task fe-coverage`で約24.5秒
- **`apps/web`の1ファイル**：`vp test run src/features/orders/form.test.ts`で1.3秒

`vp test related --run`は、測った例で18ファイル中10ファイルを5.9秒で流した。
package全体の6.8秒と差が小さいので、ファイルが少ないときは`vp test run <ファイル>`で足りる。

`task fe-verify`は、pushする前に一度流す。
バックエンドの全体のテストは、pre-pushでは流れない。変えた範囲の外へ影響しうる変更（共通のクラス、DBのマイグレーション、設定）では、pushする前に`task verify`を流す。
途中で流した範囲の外の回帰は、CIが見つける。

## git worktreeで作業するとき

エージェントは、ファイルを変える作業を始める前に、mainのworktreeが空いているかを確かめる。
空いているのは、未commitの変更（未追跡のファイルを含む）が無く、`main`ブランチにいるときである（`git status --porcelain`と`git branch --show-current`）。
空いていれば、mainのworktreeで次のようにブランチを切って作業してよい。
worktreeを作らないので、worktreeごとの`node_modules`と`npm ci`が要らない。

```bash
git fetch origin main && git switch -c <ブランチ> origin/main
```

空いていなければ、別のセッションが使っているので、`origin/main`から自分のworktreeを作り、mainのworktreeで変更、commit、テストをしない。
commitを終えて作業ツリーがきれいでも、`main`以外のブランチにいるmainのworktreeは、そのブランチの持ち主が使っている。
別のセッションがブランチを切り替えると、未commitの変更がそのブランチへ移り、持ち主の次のcommitとpushが別のブランチへ入る。
同じ`backend/build`へ書くGradleのテストが重なると、クラスが見つからない失敗になる。
mainのworktreeで作業を始めたセッションは、PRを作ったあと（または作業をやめるとき）に、作業ツリーをきれいにして`git switch main`でmainへ戻し、worktreeを空ける。
作業の途中で別のセッションの変更が混ざったら、自分の変更を`git stash -u`などで退避し、自分のworktreeで適用する。
調べるだけの作業はmainのworktreeで行ってよい。
mainのworktreeが空いていないとき、ブランチや作業ツリーを変えるgit（`git checkout`や`git switch`など）は、PreToolUseフック`block-main-worktree-git`が拒否する（[Kiroのフック](../agents/kiro-hooks.md#block-main-worktree-git)）。
フックは、空いていても`git clean`を拒否する。
mainのworktreeが`main`ブランチにいるとき、そこのファイルへの書き込みは、PreToolUseフック`block-main-worktree-writes`が拒否する（[Kiroのフック](../agents/kiro-hooks.md#block-main-worktree-writes)）。
ブランチを切る前に書くと、worktreeが空いていないと判定され、あとから`git switch -c`で切れなくなるためである。

worktreeを作る前に、mainのworktreeで`npm ci`を実行しておく。
mainのworktreeは最初にcloneした作業ツリーで、`git worktree list`の1行目に出る。
実行しておかないと、新しいworktreeでの`npm ci`は、mainのworktreeにlefthookが無いことを知らせる`prepare`のメッセージで失敗する。

worktreeには`node_modules`が無いため、作った直後にルートとフロントエンドの依存を入れる。

```bash
git worktree add -b <ブランチ> ../<ディレクトリ> origin/main
cd ../<ディレクトリ>
mise trust         # mise.tomlのhttp:kiro-cliがtrustを要する（ADR-090）
mise install --locked  # 未導入の版だけ入れる
npm ci             # Lefthookとcommitlint
task fe-install    # フロントエンド
```

`mise trust`を実行しないと、shimsが`Config files in … are not trusted`で止まり、`task`を呼ぶフックも失敗する。
依存を入れないと、commitとpushのフックがcommitlintとフロントエンドの検査の依存を見つけられずに失敗する。
`npm install`は手元のnpmで`package-lock.json`を書き直し、worktreeに差分を残すことがあるため使わない（npm 11.4.2では`libc`の項目が消えた）。

compose-testを使うTask（`task test`や`task e2e`など、対象は[compose-testのslot](test-slots.md#対象の-task)）は、複数のworktreeで同時に実行してよく、引数もファイルも足さない。
Taskが実行ごとに空いているslotを取り、開始時に次の1行を出す。

```text
slot 1: web http://localhost:21173、backend http://localhost:21080、Keycloak http://127.0.0.1:21081、WireMock http://127.0.0.1:21082（Compose project spring-modulith-test-1）
```

自分のstackには、この行のURLで接続する。
4つのslotがすべて使用中なら、Taskは最大15分待ち、30秒ごとに待っていることとslotを持つworktreeを出すので、止めずに待つ。
出力に自分のworktreeが出ていて、そのworktreeで動いている実行が無ければ、中断した前の実行がslotを持ったまま残っている。
[compose-testのslot](test-slots.md#中断した実行が残した-slot)の手順で片付ける。

### 開発環境は同時に1つのworktreeしか起動できない

`task dev`、`task compose-up`、`task fe-dev`が使う開発環境は、worktreeごとに分かれない。
一度に起動できるのは1つのworktreeで、別のworktreeで起動する前に、起動中のほうを`task compose-down`などで止める。

- **`.env`が無い。** `.env`はgitignoreされていて、worktreeには存在しない。開発環境を動かすworktreeでは、`cp .env.example .env`で作ってパスワードを変更する。`.env.test`は、テスト系のTaskが`.env.test.example`から自動で作るので、手で作らない。
- **Composeのprojectとボリュームが共有される。** `docker/compose.yml`の`name:`は`spring-modulith-local`で固定なので、PostgreSQL、Keycloak、Grafanaのボリュームがworktreeをまたいで同じになる。2つ目のworktreeで`task compose-up`すると、エラーなしに、そのworktreeのファイルでコンテナが作り直される。
- **ホスト側のポートが固定である。** Keycloakの8080とWireMockの8090は固定で、PostgreSQL、Grafana、Collectorのポートは`.env`の値（`DB_PORT`など）で決まる。別のprojectで同じポートを使うと、`port is already allocated`で起動に失敗する。
- **Viteの開発サーバーは5173に固定である。** `strictPort: true`なので、別のworktreeが5173を使っていると起動に失敗する（[ADR-033](../adr/ADR-033-pin-vite-dev-origin-and-source-proxy-port.md)）。Keycloakのrealmのredirect URIも、5173、18080、4173とcompose-testのslot用のポートに固定している。ほかのポートで動かすと、ログインのコールバックが拒否される。
- **initdbとrealmは、ボリュームを作った最初の起動でしか効かない。** `docker/initdb`と`docker/keycloak/realm.json`が変わったら、`task compose-reset CONFIRM_RESET=yes`でボリュームを消して作り直す（ほかのサービスのデータも消える）。realmにredirect URIを足しても、既存のボリュームでは「Import skipped」になり、Keycloakに届かない。
- **マイグレーションの版が違うと、DBが壊れる。** ボリュームを共有したまま、版の違うworktreeで`task be-migrate`すると、古い版のmigrateが警告なしに成功し、アプリのロールが`permission denied for schema product`になることがある（新しい版のchangeset 012がGRANTを外したため）。古いinitdbで作ったボリュームに新しい版のmigrateをかけると、`role "product_module" does not exist`で失敗する。

次のTaskは開発環境を使わないので、開発環境の起動中でも、worktreeごとに同時に実行できる。

- `task be-test`は、Testcontainersが空いているホストポートへDBなどを起動する。`backend/src`に固定のホストポートの指定がない。
- compose-testを使うTaskは、前節のとおりslotで分かれる。開発用のKeycloakが`127.0.0.1:8080`で動いていても、slot 0を飛ばして別のslotを取る（[compose-testのslot](test-slots.md#割り当ての規則)）。

## エージェントがcommitとpushをするとき

エージェントはcommitとpushを次のTaskだけで行い、`git commit`と`git push`を直接実行しない。
shellのツールで`git commit`か`git push`を直接実行すると、PreToolUseフック`block-agent-git`が拒否する（[Kiroのフック](../agents/kiro-hooks.md#block-agent-git)）。
フックはtool callの時間切れより長くかかることがあるので、どちらのTaskもフックの終わりを待たずに戻り、`task agent-wait`で待つ。
`task agent-commit`は本物のindexの写しからcommitする（理由は[ADR-091](../adr/ADR-091-commit-agent-changes-from-a-copy-of-the-index.md)）。

```bash
task agent-commit -- <メッセージのファイル> <パス>...
task agent-wait
task agent-push
task agent-wait
```

pre-pushの検査は作業ツリーを対象にする。
`task agent-push`は、追跡しているファイルに未commitの変更があると、push するコミットを検査できないので、変更のファイルを出して止まる。commitするか退避してから実行する。

commitやpushを始められないときは、Taskが理由と直し方を出して止まるので、それに従う（例：worktreeを作った直後で`commitlint`が無いときは、`task agent-commit`が`npm ci`を促す）。
Taskは失敗の終了コードを201にまとめるので、元の終了コードは出力の`exit=`の行かTaskのエラーの`exit status`で読む。
`task agent-wait`が「まだ実行中です」と出したら（Taskのエラーは`exit status 75`）、同じコマンドをもう一度実行する。

Kiro Web のサンドボックスでは、背景のプロセスが tool call の終了で止まる。
`task agent-commit`か`task agent-push`と`task agent-wait`を同じ tool call で実行し、`AGENT_GIT_WAIT_SECONDS`で待つ秒数を tool call の上限より短く延ばす（[Kiro Web の開発環境](../local-env-setup/kiro-web.md)）。

```bash
task agent-push && AGENT_GIT_WAIT_SECONDS=1500 task agent-wait
```

失敗を報告した実行のディレクトリは、ログを読めるように残る。
消し方と、indexをcommitに合わせるコマンドは、`task agent-wait`が出す。

前の`task test`を止めたときは、止めた`task test`のコンテナがslotを持ったまま残ることがある。
そのままやり直しても次の`task test`は別のslotを取るが、片付けるまでslotを1つ使い続けるので、[compose-testのslot](test-slots.md#中断した実行が残した-slot)の手順で片付ける。

Lefthookの出力は`lefthook.yml`の`output`で絞ってある（[Lintとテストのリファレンス](lint-and-test.md)）。
`LEFTHOOK_OUTPUT=summary,failure`でさらに絞ると、成功の扱いで出る`adr-check`と`test-weakening`の注意喚起が消えるので、付けない。

## APIを変更するとき

```bash
# Controller や DTO を変更する
task api-gen
```

契約と生成物の確認、コミット、CIの検査は[APIを変更する](../web-api/runbook-api-change.md)を参照する。
エージェントが`presentation`の下のJavaファイルを書き込むと、Kiroのフック`api-gen-reminder`が`task api-gen`を促す（[Kiroのフック](../agents/kiro-hooks.md#api-gen-reminder)）。

## ローカル環境を初めて起動するとき

```bash
cp .env.example .env       # 環境変数を用意し、パスワードを変更する
task compose-up            # PostgreSQL、Keycloak、Collector、Grafanaを起動する
task be-migrate            # 初回はマイグレーションを明示実行する
task dev                   # 依存を起動し、バックエンドを起動する
# 別のターミナルで
task fe-install            # 初回はフロントエンドの依存をインストールする
task fe-dev                # SPAを起動し、APIとOIDCを同一オリジンでproxyする
```

`task dev`（`task be-run`）は、業務データ（product、ordering、payment）が空なら、バックエンドの起動の前に開発用の代表データを入れる。
`task be-migrate`の前に`task dev`を実行したときは表がないので入らず、マイグレーションの後の次の起動で入る。
シーダーはテストのソースにあるので、テストのソースがコンパイルできないと`task be-run`と`task dev`は起動しない。
その場合はテストを直すか、`backend`で`./gradlew bootRun`を直接実行する。

`.env.example`に変数が増えたら、`.env`に同じ変数を足す。
既存の`.env`と`.env.test`の値は上書きされない。
Taskのテスト系タスクは、`.env.test`に足りない変数を`.env.test.example`の行のまま追記し、追記した変数名を出す。
たとえば決済代行のClientを足した変更の後は、既存の`.env`へ`.env.example`の`PAYMENT_GATEWAY_BASE_URL`の行を足す。
メールを送るClientを足した変更（[ADR-125](../adr/ADR-125-send-mail-with-ses-v2-api-and-fake-it-with-wiremock.md)）の後は、既存の`.env`へ`.env.example`の`MAIL_SENDER_`と`AWS_`で始まる8行を足す。
SESの接続先（`AWS_ENDPOINT_URL_SESV2`）などは、Springが`.env`から読み、`SesV2ClientConfig`がClientに渡す。
`task be-run`、`./gradlew bootRun`、IDEのどれで起動しても同じに効く。
`.env`に`AWS_`の行がないと、Clientは本物のSESへ向かう設定になるので、8行とも足す。
`task compose-up`などが`OTEL_SERVICE_NAMESPACE is required`のように変数不足で止まったときは、これが原因である。
失敗したイベント出版の定期の再投入を足した変更の後は、既存の`.env`へ`.env.example`の`EVENT_PUBLICATION_RESUBMISSION_ENABLED`、`EVENT_PUBLICATION_RESUBMISSION_WAIT_AGE`、`EVENT_PUBLICATION_RESUBMISSION_IN_FLIGHT_STALENESS`、`EVENT_PUBLICATION_RESUBMISSION_INTERVAL`の4行を足す（[ADR-079](../adr/ADR-079-resubmit-failed-event-publications-periodically-with-shedlock.md)）。
ローカルでは定期の再投入が短い間隔で有効なので、`FAILED`の出版は消した注文を指すものも回数の上限まで自動で再投入され、そのたびにリスナーのERRORが出る。

期限を過ぎた冪等性キーの定期の掃除を足した変更の後は、既存の`.env`へ`.env.example`の`IDEMPOTENCY_KEY_PURGE_ENABLED`と`IDEMPOTENCY_KEY_PURGE_INTERVAL`の2行を足す（[ADR-126](../adr/ADR-126-require-idempotency-key-on-all-non-safe-business-apis.md)）。
この行がないと、`task dev`と`task compose-up`は変数の不足で止まる。

完了したイベント出版のarchiveの行を保持期限で消す変更の後は、既存の`.env`へ`.env.example`の`EVENT_PUBLICATION_ARCHIVE_RETENTION_ENABLED`の行を足す（[ADR-120](../adr/ADR-120-keep-abandoned-event-publications-out-of-archive-retention.md)）。
この行がないと、`task dev`と`task compose-up`は変数の不足で止まる。

定期の再投入のロックの表（`010-create-shedlock-table`）を足した変更の後は、既存のローカルのDBに`task be-migrate`を実行する。
表がないと、定期の再投入は毎回`Event publication resubmission failed`のWARNで失敗する。

マイグレーションロールをsuperuserから分けた変更の後は、既存の`.env`へ`.env.example`の`POSTGRES_SUPERUSER_PASSWORD`の行を足す（[DB接続情報とロール分離](../database/connections.md)）。
この行がないと、`task compose-up`と`task dev`はPostgreSQLのsecretを作れずに止まる。
既存の`postgres_data`ボリュームでは`docker/initdb`が再実行されず、`demo_migration`はsuperuserのまま残るため、`task compose-reset CONFIRM_RESET=yes`でボリュームを消し（ほかのサービスのデータも消える）、`task compose-up`で起動してから`task be-migrate`を実行する。

モジュールごとのDBロール（`docker/initdb/03-create-module-roles.sh`、012 changeset）を足した変更と、`tenancy`のロール（014 changeset）を足した変更の後も、既存の`postgres_data`ボリュームでは`docker/initdb`が再実行されず、モジュールのロールがないまま残る。
`task be-migrate`は012と014のchangesetのGRANTがロールの不在で失敗するため、`task compose-reset CONFIRM_RESET=yes`でボリュームを消し、`task compose-up`で起動してから`task be-migrate`を実行する（[DB接続情報とロール分離](../database/connections.md)）。

セッションの利用者を`AppUserPrincipal`にした変更（[ADR-096](../adr/ADR-096-require-app-user-principal-for-audit-columns.md)）の後は、ブラウザでログアウトしてログインし直す。
ローカルのDBはセッションを残すため、変更の前のセッションのままでは書き込みが500になる（[APIの認証、セッション、権限](../web-api/authentication-and-session.md)）。

テナントと所属の表（016 changeset）を足した変更（[ADR-101](../adr/ADR-101-keep-tenants-and-roles-in-app-database.md)）の後は、既存のローカルの環境で次の順に実行し、ブラウザでログアウトしてログインし直す。

```bash
task keycloak-reimport   # 利用者の ID を固定し、レルムの役割を消した realm.json を読み直す
task be-migrate          # テナントと所属の表を作る
task be-seed             # 2 つのテナントと、test-user と test-admin の所属を入れる
```

`task keycloak-reimport`はKeycloakのデータだけを消して読み直すため、Keycloakのログインのセッションも消える。
読み直さないと、Keycloakのtest-userとtest-adminのIDがseedの所属の利用者と食い違い、ログインしても所属がなく、所属を待つ画面になる。
`task be-seed`は、業務データがあっても、足りないテナントと所属だけを入れる。
test-userは2つのテナント（サンプル商事、サンプル物産）に属するのでログインの後にテナントを選ぶ画面が出て、test-adminはサンプル商事だけに属するので選ばずに業務の画面に入る。

セッションをPostgreSQLに移した変更（023 changeset、[ADR-111](../adr/ADR-111-store-sessions-in-postgresql-until-user-growth-needs-redis.md)）の後は、`task be-migrate`でセッションの表を作ってからバックエンドを起動し、ブラウザでログインし直す。
表がないと、ログインの最初の要求がセッションを保存できずに失敗する。
Redisのセッションは引き継がない。

業務テーブルをテナントの列とRLSを持つ形に作り直した変更（018から020のchangeset、[ADR-107](../adr/ADR-107-isolate-tenants-with-rls-set-per-transaction.md)）の後は、`task be-migrate`を実行し、それが消したローカルの商品、注文、決済の代表データを`task be-seed`で入れ直す。

公開先は次のとおり。

- フロントエンド：<http://localhost:5173>（ブラウザで開く入口）
- バックエンド：<http://localhost:18080>
  Swagger UIは<http://localhost:18080/swagger-ui.html>で開く（[配信点の条件](../frontend/build-and-delivery.md#配信点の条件)）。
  先にフロントエンドでログインしておくと、`__Host-`のCookieが同じhostのこのポートへも送られる。
- Keycloak：<http://localhost:8080>
- Grafana：<http://localhost:3000>（`.env.example`の値。ポートは`.env`の`GRAFANA_HOST_PORT`。トレースの見方は[ローカルでトレースを見る](../observability/runbook-local-traces.md)）

ツールの導入は[開発環境構築ガイド](../local-env-setup/setup.md)を参照する。

## 代表データを入れ直すとき

```bash
task be-seed-reset CONFIRM_RESET=yes   # 業務データを消して代表データを入れ直す
task be-seed                           # 業務データが空のときだけ代表データを入れる
task be-seed-tenancy                   # テナントと所属だけを入れる
```

`task be-seed`は業務データが空のときだけ代表データを入れ、`task be-seed-tenancy`は業務データを入れずにテナントと所属を毎回入れるので、テナントと所属だけが要るE2Eは`task be-seed-tenancy`を使う（[DB操作コマンドのリファレンス](../database/commands.md)）。

代表データ（商品、注文、決済）は、`TenancySeeds`の2つのテナント（サンプル商事、サンプル物産）の両方に入る（[ADR-107](../adr/ADR-107-isolate-tenants-with-rls-set-per-transaction.md)）。
業務データが空かの判定とresetの削除は、`tenancy.m_tenant`のテナントごとに、そのテナントを設定して行う。
業務テーブルはRLSでテナントごとに分かれ、テナントを設定しないまま読むとエラーになるからである（[PostgreSQLのマルチテナント設計](../database/postgresql-multitenancy.md#全テナントの行を書き換える処理)）。

reset は業務テーブルの6表（`product.m_product`、`product.t_idempotency_key`、`ordering.t_order`、`ordering.t_order_line`、`ordering.t_idempotency_key`、`payment.t_payment`）だけを消す（キーの表を消す理由と、`tenancy.t_idempotency_key`を残す理由は[ADR-126](../adr/ADR-126-require-idempotency-key-on-all-non-safe-business-apis.md)の「保存期間と掃除」）。
`tenancy`の表、`modulith`の出版の表、Liquibaseの管理表は残す。
消した注文を指す出版が残ることがあり、手での1回の再投入（`EVENT_PUBLICATION_RESUBMIT_ONCE_TARGET`）で再投入しても注文がないか状態が違うので、決済代行は呼ばれない。
出版も消したいときは`task compose-reset CONFIRM_RESET=yes`でDBを作り直す。
接続先がローカルかテストでないとき（`OTEL_DEPLOYMENT_ENVIRONMENT_NAME`が`local`か`test`でない、または`DB_HOST`がloopbackでない）は、DBに触れずに失敗する。

## 代表データを足すとき

代表データのコードは`backend/src/test`にあり、`LocalDataSeeder`（`task be-seed`の入口）だけが呼ぶ。
商品、注文、決済の行を足す手順は次のとおり。

1. 行を足すモジュールの`<Module>Seeds`に書く。
   商品と注文は、`ProductSeeds`と`OrderSeeds`の`SPECS`に1行足す。
   決済は`BusinessSeeds`の`PAYMENTS`に、決済記録を付ける注文の客先注文番号を足す。
   Seedsは、Repositoryがpackage-privateでSeedsがそれを使うモジュール（`ordering`の`OrderSeeds`、`payment`の`PaymentSeeds`）なら、Repositoryと同じ`infrastructure.persistence`に置く。
   Repositoryを使わないSeeds（`product`の`ProductSeeds`は`TestProducts`で入れる）は、モジュールのルートのpackageに置く。
2. 行の`public_id`と、名前や金額のFakerの値は、[SeedValues](../../backend/src/test/java/com/example/demo/testkit/SeedValues.java)に、その行の自然キー（商品コード、客先注文番号など）を渡して作る。
   値はseedとテナントとキーだけで決まるので、行を足しても、ほかの行の値は変わらない。
   乱数を行の順に引かず、行の位置や件数から値を決めない。
   キーは、テナントの中で、表をまたいで一意にする。
3. 新しいモジュールのSeedsは、[BusinessSeeds](../../backend/src/test/java/com/example/demo/testkit/BusinessSeeds.java)の`insert`に呼び出しを足す。
   新しい表は`LocalDataSeeder.BUSINESS_TABLES`に、子から順に足す。
   足し忘れは、`LocalDataSeederTest`の`businessTablesCoverAllBusinessTables`（resetの対象が全表と一致する）と`seedsRepresentativeDataOnlyWhenEmpty`（各表に行がある）が止める。
   RLSでテナントを分ける表を足したときは、`TenantIsolationTest`が別のテナントの行を入れる処理にも、その表の行を足す。
   足さないと、`otherTenantRowsAreInvisible`が落ちる。
4. 手元のDBは`task be-seed-reset CONFIRM_RESET=yes`で入れ直す。

注文`SEED-C01`から`SEED-C06`の状態と決済の状態は、検証スキル（`/verify-demo`）が読む。
変えると`LocalDataSeederTest`が落ちるので、`/verify-demo`も`/maintain-verification-skill`で直す。
`SEED-C07`以降の注文と、商品は、`/verify-demo`の前提を変えずに足せる。

テストは代表データの値と件数に頼らない。
テストが要る行は、そのテストが`TestProducts`のような補助か、`AsModule`を通したjOOQのinsertで入れる。
`TestConventionsArchTest`の`devSeedDataIsUsedOnlyByLocalDataSeeder`が、`LocalDataSeeder`のほかが`BusinessSeeds`、`SeedValues`、`ProductSeeds`、`OrderSeeds`、`PaymentSeeds`を使うことを止める。
名前が`Seeds`で終わるクラスを足したら、この規則の`DEV_SEED_CLASSES`にも足す。
足し忘れは、`seedsClassesAreListedAsDevSeedClasses`が止める。
代表データではないクラス（`TenancySeeds`など）は、その規則の除外に名前を足す。

## changesetを追加するとき

作りかけのchangesetを確認する間は次の順で実行する。

```bash
task be-migrate-dev
task be-generate-jooq
task test-dev
```

スキーマタグを確定した後は次の順で実行する。

```bash
task be-refresh-jooq
task be-verify-migrations
task test
```

生成物の管理は[jOOQコード生成物の管理](../database/jooq-codegen.md)を参照する。

## pushする前

変更した領域の入口Taskを実行し、最後に重複検査を実行する。

```bash
task verify
task fe-verify
task lint-duplicates
```

バックエンドだけ、またはフロントエンドだけを変更した場合は、変更していない領域のTaskを省く。
`frontend/apps/web/src/routes/`を変更した場合は、`task fe-route-tree-check`で`routeTree.gen.ts`の再生成漏れがないことを確かめる。
このTaskは、Collectorのroute allowlistが`routeTree.gen.ts`の`fullPaths`と一致することも確かめる。
OpenAPI契約かOrvalの設定を変更した場合は、`task api-client-check`で`packages/api/src/generated`の再生成漏れがないことを確かめる。

## E2Eテストを実行するとき

```bash
task e2e
```

開発用のKeycloak（`127.0.0.1:8080`）が動いていれば、slot 0を飛ばしてslot 1以降を使う。
`task e2e-up`がwebかbackendのポートを使用中と報告して止まったときは、そのポートを使うプロセスを止める。
`task e2e-up`は`task be-seed-tenancy`でテナントと所属だけを入れる（[代表データを入れ直すとき](#代表データを入れ直すとき)）。
商品は各テストが商品を登録するAPIで作る（[ADR-130](../adr/ADR-130-create-e2e-data-per-test-with-product-registration-api.md)）。

失敗した環境を調べるときは`E2E_KEEP_ENV=1 task e2e`で残す。
`task e2e-up`は起動だけで片付けないので、直接実行したときは、出力のComposeプロジェクトを`-p`に渡し、`docker compose -p spring-modulith-test-<n> -f docker/compose-test.yml --profile e2e down --volumes --remove-orphans`で自分で片付ける。
片付けるまで、そのslotを持ち続ける。
前提と調べ方は[E2Eテストの方針と書き方](../e2e/testing-strategy.md)を参照する。

## ミューテーションテストを実行するとき

```bash
task mutation-test
```

PRのCIと同じく差分のクラスだけを変異させるときは、比べる参照を渡す。

```bash
task mutation-test PIT_CHANGED_SINCE=origin/main
```

## docsを変更するとき

```bash
task lint-md
task okf-check
```

`task okf-check`は、ADRの番号の重複、索引と本文の不一致、リンクのラベルと宛先の番号の不一致も検査します。
ADRを追加または番号を変えたときは、`docs/adr/index.md`の行も同じ変更で直します。

## スキルを導入または更新するとき

```bash
task skills-check
```

導入と更新の手順は[スキルの取得元と更新](../agents/skill-sources.md)に従います。

## GitHub Actionsのworkflowを変更するとき

```bash
task lint-actions
task lint-actions-security
task ci-gate-check
```

`task ci-gate-check`にはPython 3とPyYAMLが要る（ローカルでは`sudo apt install python3-yaml`）。
`ci.yml`にジョブを足したときは、`CI gate`の`needs`にも足す。
jobが呼ぶタスクの定義ファイルと、ルートの`Taskfile.yml`を、`paths:`と、そのjobを絞る`changed.sh`の引数へ入れる（[Taskfileの書き方](taskfile.md#ciとgitフック)、`task ci-gate-check`が検査する）。
ジョブを入力が変わったPRだけで動かすときは、`changes`ジョブを足し、`tooling/ci-changes/changed.sh`に入力のglobを渡す。
除外は`!`で始める。
1つの`changes`ジョブが複数の判定を出すときは、stepに`id`を付け、`steps.<id>.outputs.run`をジョブの`outputs`へ写し、絞るjobの`if`で`needs.changes.outputs.<名前>`を参照する。
`ci.yml`から呼ばない`pull_request`のworkflowは、`tooling/ci-gate-check/excluded.tsv`に理由を書く。
`zizmor.yml`の`zizmor-action`の`version`は、`mise.toml`のzizmorと同じ版にする。

## リリース設定を変更するとき

```bash
task release-check
```

## Collectorの設定を変更するとき

```bash
task otel-collector-check
```

このタスクは、バックエンドのログに加えて Faro の fixture もフロントエンドの pipeline（`logs/frontend`）に流して出口を検査する。
例外、View、LCP、INP、CLS の session 相関と、URL token、UUID の session ID、利用者情報が残らないことを確かめる。
最初に、Collector の route allowlist が `routeTree.gen.ts` の `fullPaths` と一致することを確かめる。
`config.yaml` と `frontend.yaml` の重複した定義が同じであること、各ファイルが単独で検証を通り、起動して開く受け口が期待どおりであることも確かめる。
ログ属性の allowlist は[可観測性データの規約](../observability/conventions.md)を参照する。

## DASTを実行するとき

```bash
task scan-dast
task scan-dast-active
```

slotを取り、slotのPostgreSQL、Keycloak、WireMockと、slotによらず固定のポート4173、18081、18082を使う。
開発環境、`task test`、`task e2e`とは同時に実行できるが、2つの`task scan-dast`は同時に実行できず、2本目はポートの確認で失敗する。
ZAPとbackendは`--network host`で起動するので、Docker Desktopではhost networkingを有効にしておく必要がある。
backendの起動の前に`task be-migrate`でマイグレーションを適用するため、JDKが要る。
レポートは`build/dast/`に出力する（[ADR-056](../adr/ADR-056-run-authenticated-dast-with-zap-in-ci.md)）。

## ローカルサービスを確認するとき

```bash
task compose-ps
task oidc-check
task compose-logs   # すべてのサービスのログを追う
task keycloak-logs  # Keycloakのログだけを追う
```

## ローカルサービスを停止するとき

```bash
task compose-down
```

全サービスのローカルデータを破棄して初期化するときだけ、確認値を指定する。

```bash
task compose-reset CONFIRM_RESET=yes
```

DBの本番適用と切り戻しは[DBのデプロイと切り戻し](../database/runbook-deploy-and-rollback.md)を参照する。

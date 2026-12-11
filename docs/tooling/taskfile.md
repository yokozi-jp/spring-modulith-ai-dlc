---
type: Convention
title: Taskfile の書き方
description: ルートの Taskfile と taskfile/ の領域ごとのファイルの分け方、シェル設定、公開タスクと説明、変数上書き、環境ファイルの分離、実行順序、後片付け、破壊操作の確認、外部ツールの固定、CI とフックとの一致、文書同期、検査を足すときに直す場所を定める規約。Taskfile.yml か taskfile/ を書く、または直すとき、tooling に検査を足すときに読む。
tags: [convention, tooling, taskfile, ci]
---

# Taskfileの書き方

`set: [errexit, nounset, pipefail]` を維持し、順序が要る処理は `deps` ではなく `cmds` で順に呼ぶ。
環境ファイルはタスクごとに分離し、破壊操作は明示確認変数がなければ失敗させる。
CI と Lefthook は同じタスクを呼び、公開タスクを変えたら関連文書を同じ変更で更新する。

このプロジェクトは、開発コマンドの共通入口としてTaskを使う。
実行するTaskのバージョンは`mise.toml`へ固定し、ローカルとCIは`mise.lock`の版とchecksumから入れる（[ADR-090](../adr/ADR-090-pin-cli-tools-with-mise-lock.md)）。
基準となる定義は[Taskfile.yml](../../Taskfile.yml)と、`includes:`で取り込む[taskfile/](../../taskfile/)の領域ごとのファイルを参照する。

## ファイルの分け方

`Taskfile.yml`は、共通の`vars`、`default`、`help`、`dev`、`check`、`verify`、`setup`、複数の領域が呼ぶ内部タスクと、`includes:`だけを持つ。
そのほかのタスクは`taskfile/<領域>.yml`に置く（`backend`、`frontend`、`api`、`e2e`、`local-stack`、`observability`、`dast`、`docs`、`skills`、`formal-verify`、`release`、`security`、`agent`、`repo`）。
`includes:`は`flatten: true`と`dir: .`を付けるので、タスク名と作業ディレクトリは分ける前と同じである。
`set`と`vars`はルートのものを引き継ぐ。
領域は、CIがどのファイルの変更で検査を動かすかを決める単位でもある（[ADR-150](../adr/ADR-150-narrow-ci-triggers-to-the-inputs-each-check-reads.md)）。
タスクを足すときは、同じ領域のファイルへ置く。
複数の領域が呼ぶ内部タスクは、ルートの`Taskfile.yml`に置く（例：`_ensure-test-env`）。
ルートはどのworkflowの`paths:`にも入るので、領域のファイルに置くと、無関係な検査がそのファイルの変更で動く。
1つの領域の中でしか呼ばないタスクは、その領域のファイルに置く（例：`be-sbom`は呼び先の`security.yml`にある）。
ファイル名に`compose`を使わない。
lefthookとCIが`**/compose.yml`をComposeファイルとして検査する。

## スキーマとシェル設定

Taskfileはスキーマバージョン3を使う。
コマンドの途中で失敗を見落とさないよう、ルートで次の設定を維持する。

```yaml
version: "3"
set: [errexit, nounset, pipefail]
```

Taskはコマンドごとにシェルを実行する。
変数代入、`cd`、`trap`などの状態を複数行で共有する処理は、一つの複数行コマンドへまとめる。
単純な作業ディレクトリの変更には`cd`ではなく`dir`を使う。

## 公開タスクと説明

利用者が直接実行するタスクには`desc`を付ける。
`task --list`には`desc`を持つ公開タスクだけを表示し、前提確認などの部品は`internal: true`にする。
引数なしの`task`と`task help`は一覧表示だけを行い、時間のかかる処理や破壊操作を開始しない。

タスク名は用途が分かる名前にし、既存の接頭辞を維持する。
バックエンドは`be-*`、Composeは`compose-*`、検査は`lint-*`または`scan-*`を使う。

## 変数の上書き

利用者やCIから変更できる値には、CLI変数または環境変数を優先するデフォルトを定義する。

```yaml
vars:
  TEST_ENV_FILE: '{{.TEST_ENV_FILE | default ".env.test"}}'
```

Taskfile変数とシェル環境変数は同じものではない。
コマンドが環境変数として参照する値は`env`で明示的に渡す。
未設定と空文字の両方を拒否する必要がある資格情報は、空文字を許す`requires`だけに任せず`preconditions`で検証する。

## 環境ファイルの分離

ルートの`dotenv`で`.env`を全タスクへ読み込ませない。
ローカルDB操作だけが`.env`を読み、テストだけが`.env.test`を読む。
`.env`は`.env.example`から、`.env.test`は`.env.test.example`から、それぞれ`cp`で作るGit除外のローカルファイルである。
テンプレートの`.env.test.example`だけをGitで管理する。
`.env.test`を読むタスクは、内部タスク`_ensure-test-env`を`deps`に持つ。
`_ensure-test-env`は、`.env.test`が無いときは`.env.test.example`からコピーする。
既存の値は上書きせず、`TEST_ENV_FILE`で選んだファイル（既定は`.env.test`）に無い変数だけを、`.env.test.example`の行のまま追記して、追記した変数名を標準エラーに出す。
`task`を通らないCIのcomposeとdocker runは、workflowの`cp .env.test.example .env.test`でコピーする。
本番マイグレーションとDB切り戻しはローカルの環境ファイルを読まず、CIまたはデプロイ環境から注入された資格情報だけを使う。

環境ファイルを切り替えられるタスクは、`COMPOSE_ENV_FILE`または`TEST_ENV_FILE`の上書きを維持する。
タスクから別のタスクを呼ぶ場合も、選択された環境ファイルを明示的に引き継ぐ。

## タスクの実行順序

Taskの`deps`に複数のタスクを書くと並列実行される。
起動後にマイグレーションする処理や、静的解析後に隔離テストを実行する処理には`deps`を使わない。
順序が必要な処理は`cmds`内で`task:`を順番に呼ぶ。

```yaml
tasks:
  verify:
    cmds:
      - task: be-lint
      - task: test
```

並列実行してよいことを確認できた独立処理だけに`deps`を使う。

## 後片付けと終了コード

一時的なComposeスタックを使うタスクは、途中で失敗しても停止とvolume削除を実行する。
元の処理が失敗した場合は元の終了コードを返し、元の処理が成功して後片付けだけ失敗した場合は後片付けの終了コードを返す。
調査用に環境を残す例外は、ローカルで明示の変数（`task e2e` の `E2E_KEEP_ENV=1`）を指定し、かつ元の処理が失敗したときに限る。
`CI` が空でなければ例外を無視して必ず片付ける（[ADR-057](../adr/ADR-057-adopt-playwright-for-e2e-tests.md)）。

Taskの`defer`で実行した後片付けの失敗は、元のタスクを失敗させない。
また、Taskのシェルでは`trap`の`EXIT`の中で呼んだ`exit`の値がタスクの終了コードに反映されず、`trap`に入る前の終了状態がそのまま返る。
そのため`trap`で壊れるのは、本体が成功して後片付けだけが失敗する経路に限られる。
本体が失敗すれば`trap`の前の非0がそのまま返り、後片付けの失敗を無視するタスク（`otel-collector-check`）では`trap`のままでよい。

後片付けが初めて非0を作る経路を持つワンショットタスクでは、次の定型で終了コードを合成する（`task test`を参照）。

```sh
status=0
(
  set -e
  # 本体
) || status=$?
cleanup_status=0
first-cleanup || cleanup_status=$?
second-cleanup || cleanup_status=$?
if [ "$status" -ne 0 ]; then exit "$status"; fi
exit "$cleanup_status"
```

本体の失敗を`|| status=$?`で受けるため、外側の`errexit`を切る区間がない。
Taskのシェルは`||`の左のサブシェルでも`set -e`を守るが、bashは守らないため、この定型をbashのスクリプトへ移すときは書き直す。
後片付けの各操作は個別に`|| cleanup_status=$?`で受け、前段が失敗しても後段（ログの保存や`compose down`）を走らせる。
複数の操作が失敗したときは、最後に失敗した操作の終了コードを返す。
サブシェルの中で代入した変数は後片付けから見えないため、後片付けが読む値はサブシェルの外で設定するか、ファイルに書いて渡す。
Taskはコマンドの失敗を既定で終了コード201にまとめるため、元の終了コードを確かめるときは`task -x`（`--exit-code`）で実行する。
`task lint-taskfile`は、この定型をDockerなしで再現する`tooling/taskfile-cleanup/`のfixtureを実行し、終了コードと後片付けの実行を検査する。

検査の本体を別ファイルに置き、壊れたfixtureで自己検査する先例は`tooling/adr-lint/`と`tooling/session-sql-lint/`である。
内部タスクのコマンドはfixtureのルートを渡せないため、検査はルートを引数で受けるスクリプト（`adr-lint.mjs`、`session-sql-lint.sh`）に置き、`test.sh`がfixtureごとに終了コードと出力を確かめる。
内部タスクは`okf-check`の`dir: docs`ではなくリポジトリのルートで動くため、パスはルート相対で書く。

Ctrl-CやCIのキャンセルで中断すると、Taskはシェルを止めるため後片付けは走らない。
compose-testを使うTaskは開始時に前回の環境を破棄しないので、中断した実行のコンテナはslotを持ったまま残り、次の実行は別のslotを取る。
残ったslotの片付け方は[compose-testのslot](test-slots.md#中断した実行が残した-slot)にある。
DASTのpreviewのプロセス（4173番ポート）とbackendのコンテナ（18081番ポート）も残ることがあり、その場合はポートの検査で止まるため、止めてから再実行する。

## 破壊操作の確認

DB切り戻し、volume削除、業務データの削除は、明示確認変数がなければ外部操作の前に失敗させる。
対話式の`prompt`は`--yes`で迂回できるため、既存の`CONFIRM_ROLLBACK=yes`と`CONFIRM_RESET=yes`を置き換えない。

本番DB操作は、接続先、スキーマ、マイグレーション用ユーザー、パスワードをGradle実行前に検証する。
資格情報の値をTaskfileへ記録したり、ログへ出したりしない。

## 外部ツールとテンプレート

CIでTaskを導入するActionはcommit SHAへ固定し、Taskの正確なバージョンと配布物のチェックサムを指定する。
Dockerで実行するLintとスキャンは、イメージのタグとdigestを固定する。

Taskの`{{`と`}}`はGoテンプレートとして解釈される。
Dockerの`--format`など別のGoテンプレートをコマンドへ渡す場合は、Task側でエスケープするか、同じ結果を得られる既存コマンドへ置き換える。

## CIとGitフック

CIとLefthookは処理を複製せず、Taskfileの同じタスクを呼ぶ。
入口タスクが呼ぶ部品タスクとCIが呼ぶ部品タスクの処理を一致させる。
jobは、`run`で呼ぶタスクと、そのタスクが呼ぶタスクを定義したファイル（`taskfile/<領域>.yml`）と、ルートの`Taskfile.yml`を、workflowの`paths:`と、そのjobを絞る`changed.sh`の引数に入れる。
`task okf-check`の`task-docs-check`のように全ファイルを読む検査は、`taskfile/*.yml`と書いてよい。
タスクを別のタスクから呼ぶようにしたり、別の領域のファイルへ移したりしたとき、足りないファイルは`task ci-gate-check`が止める。
`run`と`cmds`の行頭か`;`、`&&`、`||`、`(`の直後の`task <名前>`だけを呼び出しと読み、`echo`の文字列や`desc`の中の`task`は読まない。
スクリプトの中から`task`を呼ぶ形は見えないので、手で確かめる。
`.github/actions/setup-mise`で道具を入れるworkflowは、paths条件に道具の版と入れ方を決めるファイル（`tooling/ci-gate-check/ci-gate-check.py`の`TOOLCHAIN`）も入れる。`task ci-gate-check`が検査する。
タスクを改名、削除したら、`lefthook.yml`とワークフローの`task <名前>`も直す。
直し忘れると`task lint-taskfile`が失敗する（[Lintとテストのリファレンス](lint-and-test.md)）。

## 文書の同期

公開タスクの追加、削除、改名、挙動変更では、次の文書を同じ変更で更新する。
READMEの「開発コマンド」は入口タスクだけを載せるので、入口タスクを変えたときに直す。

- [README.md](../../README.md)の「開発コマンド」
- `docs/tooling/dev-workflow.md`
- `docs/tooling/lint-and-test.md`
- DB操作を変えた場合は`docs/database/migrations.md`
- 導入バージョンを変えた場合は`mise.toml`（手順は同ファイルの冒頭）

`task okf-check`は`Taskfile.yml`か`taskfile/*.yml`の変更を検出すると、`docs/tooling/dev-workflow.md`と`docs/tooling/lint-and-test.md`が同じ差分に含まれるかを警告する。
内部タスクや実装だけの変更では文書更新を要求しないため、警告を確認して対応不要と判断してよい。
公開タスク（`task --list-all`）が`task <名前>`の形でREADMEにもdocsの文書（`docs/adr/`を除く）にも書かれていなければ、`task okf-check`の`task-docs-check`が失敗する。
引数のない`task`が実行する`default`は除く。
内部の部品なら、文書に書かずに`internal: true`にする。

変更後は`task --list`、対象タスク、`task lint-md`を実行する。
順序、環境分離、確認ゲート、後片付けに触れた場合は、その失敗経路も検証する。

## 検査を足すとき

`tooling/<名前>/`に本体を置く検査を足すときに、直す場所の索引である。
規則の正文は各リンク先にあり、ここへ写さない。

1. **コマンド**：`taskfile/<領域>.yml`にtaskを足し、最初のコマンドで`tooling/<名前>/test.sh`を呼ぶ（[検査の本体を別ファイルに置く先例](#後片付けと終了コード)と同じ形）。
2. **自己検査**：止める入力と通す入力を`tooling/<名前>/test.sh`のfixtureに置く。失敗にする状態は`test.sh`を正とする。`test.sh`が`git`を呼ぶなら`scratch-git.sh`を先にsourceする（`task lint-scratch-git`が止める）。
3. **CI**：新しいworkflowは`ci.yml`から呼び、`CI gate`の`needs`に足す（[ブランチ保護](../repository/branch-protection.md)）。足し忘れと、道具の版のファイルの`paths`漏れは`task ci-gate-check`が止める。既存のworkflowへ足すときは、そのworkflowの`paths`と`changed.sh`に`tooling/<名前>/**`を入れる。これは機械が止めないので、手で確かめる。
4. **Lefthook**：jobを足し、`glob`に検査の対象と`tooling/<名前>/`を入れ、`tooling/lefthook-glob/test.sh`に`expect`を足す。`task <名前>`の誤りは`task lint-taskfile`が止める。入れないときは、理由を[Lintとテストのリファレンス](lint-and-test.md)に書く。
5. **docs**：[文書の同期](#文書の同期)に従う。
   加えて、`lint-and-test.md`のtaskの項、「Gitフック対応」、「CI対応」を直す。
   規則を列挙する文書（`lint-and-test.md`のtaskの項）がある検査は、列挙も直す。
6. **ADR**：判断を伴うときは起こす。`task adr-check`の警告は、`frontend/`、`db/changelog/`、`docker/`、`.github/workflows/`などの変更に限られ、`tooling/`の変更では出ない。
7. **既存の違反**：同じ変更でリポジトリから探して直す（[Grill Driven Development の開発フロー](../agents/grill-driven-development.md)の「振り返り」）。

既存の`tooling/<名前>/`の検査へ規則を1つ足すだけなら、本体と`test.sh`のケースに加えて、上の5の列挙を直す。

## 出典

- Task Guide：<https://taskfile.dev/docs/guide>
- Taskfile Schema：<https://taskfile.dev/docs/reference/schema>
- Task Installation：<https://taskfile.dev/docs/installation>

---
type: Reference
title: Kiro のフック
description: .kiro/hooks のフックについて、PreToolUse フックが拒否する書き込み、git の直接実行、main の worktree への書き込みと、そこでブランチを切り替える git、presentation 層への書き込みのあとに示す task api-gen の手順、エージェントがターンを終えるときのフロントエンドの検査、トリガーごとの出力の扱い、判定の範囲、止め方、既知の限界、自己検査を示すリファレンス。エージェントの書き込みや git commit、git push、main の worktree での git checkout などがフックに拒否されたとき、フックの指示や検査の失敗を受け取ったとき、フックや守るパスを変えるときに読む。
tags: [reference, kiro, hooks, agent-skills]
---

# Kiro のフック

`.kiro/hooks/` のフックは、エージェントの操作を止めるか、操作のあとに手順と検査へ導く。
PreToolUse のフック（名前が `block-` で始まるもの）は、エージェントの書き込み、git の直接実行、main の worktree への書き込みと、そこでの git の切り替えを `exit 2` で拒否し、STDERR に直し方を示す。
`api-gen-reminder` は presentation 層への書き込みのあとに `task api-gen` を促し、`frontend-check` はエージェントがターンを終えるときに、変えたフロントエンドのファイルを検査する。

フックごとの自己検査は `.kiro/hooks/<フックの名前>.test.sh` にある。
フックの定義の `.kiro/hooks/<フックの名前>.json` の隣に自己検査がないか、自己検査が空だと、`task skills-check` が失敗する。
`task skills-check` がすべての自己検査を実行するため、`.kiro/` を変えると Lefthook の pre-commit と CI でも動く。

## block-generated-writes

`.kiro/hooks/block-generated-writes.json` が書き込み系のツールの呼び出しを `.kiro/hooks/block-generated-writes.sh` に渡し、スクリプトが判定する。
対象のツールと、判定に使う入力の項目は、スクリプトの冒頭のコメントにある。

拒否するパスと、パスの置き場所は次のとおり。

- **生成物**：`frontend/apps/web/src/routeTree.gen.ts`、`frontend/packages/api/src/generated/**`、`openapi/openapi.yaml`。パスはスクリプトだけが持つ。再生成の手順は [フロントエンドのテストと検証](../frontend/testing.md)の「生成物」にある。
- **cursor-plugins の `kiro/install.sh` が入れたファイル**：`.kiro/.kiro-plugins-installed` に載るすべてのパスと、この記録自身。載るパスは実行のたびに記録から読む。入れ直す手順は [スキルの取得元と更新](skill-sources.md)にある。

判定の範囲は次のとおり。

- このリポジトリの中のパスだけを判定し、`~/.kiro` や別の checkout のパスは通す。
- パスの `//` と `/./` は詰めてから判定し、`..` は解決しない。
- STDIN がない、JSON として読めない、`jq` がない（`mise install --locked` で入る）、パスの項目がない、のいずれかのときは書き込みを許可する。

rename や move のツールが他のファイルに加える編集と、shell のリダイレクトはフックを通らない。
これらの書き換えは、CI で動く `task fe-route-tree-check`、`task api-client-check`、`task be-openapi-check`、`task skills-check` が検出する。

## block-iwe-normalize

`iwe normalize` の通常の実行を拒否する。
hook が止めるのは shell の CLI の経路である。
MCP の経路は `.kiro/settings/mcp.json` の `disabledTools` が止める。
拒否する理由と、意図して実行する手順は [docs文書の作成と変更](../knowledge/documentation-authoring.md)の「破壊的操作」にある。
自己検査は `bash .kiro/hooks/block-iwe-normalize.test.sh` で実行する。

## shell のコマンドの読み方

`block-agent-git` と `block-main-worktree-git` は、shell のツールのコマンドの文字列を `.kiro/hooks/shell-commands.awk` で単純なコマンドに分けてから判定する。
STDIN と `jq` を読む前処理は `.kiro/hooks/lib.sh` にあり、2 つのフックが共有する。

分け方は次のとおり。

- `;`、`&`、`|`、改行、`(`、`)`、`$(`、バッククォートでコマンドを区切る。二重引用符の中の `$(` とバッククォートも区切る。
- コマンドの語の前にある予約語（`if`、`then`、`do`、`!`、`{` など）、環境変数の代入、ラッパー（`sudo`、`env`、`command`、`timeout`、`nice`、`xargs` など）と、ラッパーの option を飛ばす。
- git では、`git` の後ろの option（`-C <パス>`、`-c <キー=値>`、`--no-pager` など）を飛ばして、サブコマンドを読む。
- 引用符とバックスラッシュは shell と同じく語の一部として読み、`#` のコメント、リダイレクトの宛先、heredoc の本文はコマンドとして読まない。

shell の構文は解析しないので、次は判定できずに通す。

- `bash -c "…"`、`eval`、エイリアス、関数、スクリプトのファイルの中のコマンド。
- 引数を次の語に取る長い option を付けたラッパー（`sudo --user x git …`）。その引数をコマンドの語と読み違える。
- 区切りの語と完全には一致しない終わりの行を持つ heredoc。後ろをすべて本文として読み飛ばす。
- コマンドの途中の `$( … )` かバッククォートより後ろの語（`git -c k=$(…) checkout x` の `checkout x`）。コマンドを `$(` の手前までで判定する。

意図した回避は止めず、docs に従うエージェントを正しい手順へ導くためのフックである。
実際のセッションでエージェントがこれらの形でフックを通ったら、shell の構文解析器（`shfmt --to-json` など）で読むように作り直す。

## block-agent-git

shell のツールが `git commit` か `git push` を直接実行しようとすると拒否し、`task agent-commit`、`task agent-push`、`task agent-wait` を使うよう示す。
この規約の正文と理由は、[エージェントが commit と push をするとき](../tooling/dev-workflow.md)にある。

`.kiro/hooks/block-agent-git.json` が shell のツールの呼び出しを `.kiro/hooks/block-agent-git.sh` に渡す。
スクリプトは、[shell のコマンドの読み方](#shell-のコマンドの読み方)で分けたコマンドのうち、git のサブコマンドが `commit` か `push` のものを拒否する。
`git commit-tree`、`git status`、`git log --grep=commit` は通す。

判定の範囲は次のとおり。

- `task agent-commit` と `task agent-push` が内部で呼ぶ git は、ツールの呼び出しではないので、フックは見ない。
- ツールの呼び出しが動くディレクトリは見ない。このリポジトリの外の checkout で `git commit` をしても拒否する。
- STDIN がない、JSON として読めない、`jq` がない（`mise install --locked` で入る）、コマンドの項目がない、のいずれかのときは許可する。
- `task agent-push` が行うのは通常の push だけで、force push の手順はない。
  `.kiro/kiro-permissions.yaml` も `git push *--force*` を拒否する。
  外から入れたスキルの playbook に `git push --force-with-lease` を指示する記述（`.kiro/skills/poteto-mode/playbooks/shipping.md` など）があるが、履歴の書き換えが要る場面では止めて利用者に報告する（[Grill Driven Development の開発フロー](grill-driven-development.md)）。

## block-main-worktree-git

shell のツールが、このリポジトリの main の worktree が空いていないとき（未 commit の変更があるか、`main` 以外のブランチにいる）、ブランチや作業ツリーを変えるコマンドを実行しようとすると拒否し、`git worktree add -b <ブランチ> ../<ディレクトリ> origin/main` で自分の worktree を作るよう示す。
この規約の正文と理由は、[git worktreeで作業するとき](../tooling/dev-workflow.md#git-worktreeで作業するとき)にある。

`.kiro/hooks/block-main-worktree-git.json` が shell のツールの呼び出しを `.kiro/hooks/block-main-worktree-git.sh` に渡す。
スクリプトは、[shell のコマンドの読み方](#shell-のコマンドの読み方)で分けたコマンドのうち、次のものを判定する。

- git のサブコマンドの `am`、`apply`、`bisect`、`checkout`、`checkout-index`、`cherry-pick`、`clean`、`merge`、`pull`、`read-tree`、`rebase`、`reset`、`restore`、`revert`、`rm`、`sparse-checkout`、`stash`、`switch`。
- `gh pr checkout`。

`--help` か `-h` を付けた呼び出しと、`git stash list`、`git stash show`、`git bisect log`、`git bisect view`、`git bisect visualize` は通す。
`git worktree add` は main の worktree から実行する手順なので、`git worktree` は通す。
`git status`、`git diff`、`git log`、`git fetch` などの読み取りも通す。
`git submodule update`、`git branch -f`、`git symbolic-ref`、`git update-ref` も作業ツリーやブランチを変えうるが、判定の対象に含めない。

コマンドごとに、実行するディレクトリを次の順に決める。

1. 起点は、ツールの入力の `cwd`、なければ STDIN の `cwd`、なければフックの作業ディレクトリである。
2. コマンドの文字列で、そのコマンドより前にある最後の `cd <パス>` か `pushd <パス>` が起点を変える。
3. git の `-C <パス>` が、さらにその上で変える。

相対パスは、直前のディレクトリから解決する。
`( … )`、`$( … )`、バッククォート、パイプラインの各コマンド、`&` で背景に回したコマンドは subshell で動くので、その中の `cd` は後ろのコマンドに持ち越さない。

決めたディレクトリが次をすべて満たすとき、このリポジトリの main の worktree とみなして拒否する。

- 作業ツリーの中にある。
- `git rev-parse --git-dir` と `--git-common-dir` が同じである。`git worktree add` で作った worktree では 2 つが異なるので、通す。
- `--git-common-dir` が、フックのスクリプトを置いた checkout の `--git-common-dir` と同じである。別のリポジトリの main の worktree は通す。
- 空いていない。
  空いているのは、`git status --porcelain --untracked-files=normal` の出力が空で、`main` ブランチにいるときである。
  空いていても、`git clean` は拒否する。
  無視されたファイル（`node_modules`、`.env`）を消しうるためである。
  持ち主が commit を終えて `main` 以外のブランチにいるときは、`git switch main` と `git checkout main` だけ通す。
  持ち主が main の worktree を空けるためである。
  コマンドより前の状態を見るので、`touch f && git checkout x` のように、同じコマンドの中で変更を作ってから切り替えるものと、2 つのセッションが同時に空きを確かめるものは通る。

判定の範囲は次のとおり。

- ディレクトリを決められないときは許可する。`$` やバッククォートを含むパス（`cd $PWD`、`cd "$(git rev-parse --show-toplevel)"` など）、`cd -`、`popd` のあと、`--git-dir` か `--work-tree` を付けた呼び出し、`git -C ""`、存在しないディレクトリ、リポジトリの外のディレクトリが当たる。
- `git rev-parse --path-format=absolute` は git 2.31 から使える。それより古い git では、フックはすべて許可する。
- STDIN がない、JSON として読めない、`jq` がない、コマンドの項目がない、のいずれかのときも許可する。
- `task agent-commit` などの Task が内部で呼ぶ git は、ツールの呼び出しではないので、フックは見ない。

自己検査は、一時の main の worktree に置いたフックの写しで、拒否と許可、ディレクトリの決め方、別のリポジトリ、fail-open を確かめる。

## block-main-worktree-writes

main の worktree が `main` ブランチにいるとき、エージェントがそこのファイルへ書き込もうとすると拒否する。
worktree が空いているなら `git fetch origin main && git switch -c <ブランチ> origin/main` を、未 commit の変更があるなら `git worktree add -b <ブランチ> ../<ディレクトリ> origin/main` を示す。
先に書き込むと、`block-main-worktree-git` が「別のセッションが使っている」と判定して `git switch -c` を拒否する。
ブランチを切る前に書き込む順序の誤りを、最初の書き込みで止めるフックである。
この規約の正文と理由は、[git worktreeで作業するとき](../tooling/dev-workflow.md#git-worktreeで作業するとき)にある。

`.kiro/hooks/block-main-worktree-writes.json` が書き込み系のツール（対象のツールとパスの項目は [block-generated-writes](#block-generated-writes) と同じ）の呼び出しを `.kiro/hooks/block-main-worktree-writes.sh` に渡す。

拒否する条件は次のとおり。

- 書き込み先のパスの最も近い既存のディレクトリが、このリポジトリの main の worktree の中にある（`--git-dir` と `--git-common-dir` が同じで、`--git-common-dir` がフックを置いた checkout と同じ）。
- その worktree が `main` ブランチにいる。
- 書き込み先が `.gitignore` で無視されていない。
  `.env`、`node_modules`、ビルドの出力は通す。

判定の範囲は次のとおり。

- 相対パスは、フックを置いた checkout のルートから解決する。
  main の worktree の外のパス（linked worktree、別のリポジトリ）は通す。
- `main` 以外のブランチにいる main の worktree は通す。
  そのブランチが誰のものか、フックには分からない。
- shell のリダイレクト、`bash -c`、MCP の `iwe_create` の書き込みは通る。
  git の切り替えは `block-main-worktree-git` が止める。
- STDIN がない、JSON として読めない、`jq` がない、パスの項目がない、のいずれかのときは許可する。

自己検査は `bash .kiro/hooks/block-main-worktree-writes.test.sh` で実行する。

## api-gen-reminder

エージェントが `backend/src/main/java/**/presentation/` の Java ファイル（Controller、request と response の DTO）を書き込むと、`task api-gen` の実行と[APIを変更する](../web-api/runbook-api-change.md)の手順を促す指示を、書き込みのツールの結果に足す。
書き込みは止めない。

`.kiro/hooks/api-gen-reminder.json` の PostFileSave フックが、`matcher` の正規表現を書き込んだファイルのパスに当て、一致したら `action` の `prompt` を足す。
Kiro はツールに渡したままのパスで判定するため、`matcher` は相対パスと、別の worktree の絶対パスの両方に一致させている。
PostFileSave のコマンドの出力はエージェントに届かないので、このフックはスクリプトを持たない（[トリガーごとの出力の扱い](#トリガーごとの出力の扱い)）。

判定の範囲は次のとおり。

- 書き込み、追記、置換のツールが書いたファイルだけを判定する。shell のリダイレクト、rename や move のツールが加える編集、ファイルの削除は判定しない。
- 一致した書き込みのたびに指示を足すので、DTO を続けて変えると同じ指示が続けて出る。
- presentation の外にある `OpenApiConfig` や Controller の変更でも契約は変わるが、判定しない。再生成を忘れた契約は、CI の `task be-openapi-check` が検出する。

止めるときは、`.kiro/hooks/api-gen-reminder.json` のフックに `"enabled": false` を足す。

自己検査は `bash .kiro/hooks/api-gen-reminder.test.sh` で実行する。
Kiro と同じ JavaScript の正規表現で `matcher` を当て、presentation の下の Controller と DTO のパスの例に一致し、application 層やテストのファイルのパスの例に一致しないことを確かめる。
自己検査はパスの例だけを使い、backend の実際のファイルを走査しない。
自己検査は `.kiro/` を変えたときだけ動くため、走査すると、関係のない backend の変更が `.kiro/` の Pull Request を失敗させるからである。

## frontend-check

エージェントがターンを終えるとき、変えたフロントエンドのファイルに `vp lint` を実行し、Lint の設定か feature の配置を変えていれば Lint の設定のテストも実行する。
失敗したら、失敗したコマンドと出力を理由にして、エージェントに作業を続けさせる。
`--fix` は渡さず、ファイルを書き換えない。

`.kiro/hooks/frontend-check.json` の Stop フックが `.kiro/hooks/frontend-check.sh` を実行する。
スクリプトは、対象の checkout ごとに `frontend/` の下の変更（`git diff HEAD` と未追跡のファイル）を集め、`frontend` で次を実行する。

- `vp lint -f agent <変えたファイル>`：JavaScript と TypeScript のファイルだけを渡し、削除したファイルは渡さない。生成物と `lint/fixtures/**` は、`vite.config.ts` の `ignorePatterns` で外れる。
- `vp test run --dir lint --exclude '**/fixtures/**' lint-config feature-layout`：`frontend/lint/**` か、`frontend/lint/lint-project.js` が fixture のプロジェクトへ複製する設定のファイルを変えたとき。複製するのは、`frontend/` の `vite.config.ts`、`package.json`、`tsconfig.base.json` と、各 package の `vite.config.ts`、`tsconfig.json`、`package.json`、`components.json`、`src/style.css` である。
- `vp test run --dir lint --exclude '**/fixtures/**' feature-layout`：`frontend/apps/*/src/features/` か `frontend/apps/*/src/lib/` の下でファイルを追加、削除、rename したとき。`feature-layout` は、`lib/` の直下の module が隣にテストを持つかも検査するためである。

どのコマンドも、環境変数 `SYNCKIT_TIMEOUT` を 120,000 ミリ秒にして実行する。
better-tailwindcss は class の照会を worker に任せ、既定では 30 秒で打ち切る。
負荷が高いと打ち切られ、`vp lint` はそのファイルを `Error running JS plugin` と `Atomics.wait() failed: timed-out` の行で報告する。
この行だけのファイルは失敗として扱わず、検査しなかったファイルとして 1 行で示す。
ほかに失敗がなければ、理由はその 1 行だけになり、作業を終えてよいと伝える。

対象の checkout は、同じセッションが書き込みのツールで `frontend/` の下に書いた、同じリポジトリの checkout だけである。
セッションは main の worktree で動き、ファイルは自分の worktree で変えることが多い（[開発ワークフロー](../tooling/dev-workflow.md)の「git worktreeで作業するとき」）。
そのため、同じ JSON の PostFileSave フック `frontend-check-record` が、`frontend/` の下に書き込んだファイルの git のルートを `~/.local/state/kiro-hooks/frontend-check/<KIRO_SESSION_ID>` に記録し、Stop フックがそれを読む。
フックを読んだ checkout も、記録になければ検査しない。
別のセッションや利用者が残した変更の失敗を、その checkout に書いていないセッションに直させないためである。
7 日より古い記録は、Stop フックが消す。

サブエージェントの書き込みは、親のセッションの記録に入る。
Kiro はサブエージェントのフックにも、`KIRO_SESSION_ID` に親と同じ root conversation の ID を渡すためである。
そのため SubagentStop フックは置かず、親のセッションの Stop フックがまとめて検査する。
SubagentStop で検査すると、親のセッションが書いた checkout の失敗を、読み取りだけのサブエージェントにまで直させることになる。

Kiro は Stop のフックを、1 回のプロンプトにつき 1 回だけ実行する。
失敗を返して作業を続けたあとにもう一度ターンを終えるときは、フックが動かずにそのまま止まる。
直っていない失敗は、次のプロンプトの終わりにもう一度返る。

判定の範囲は次のとおり。

- 理由に載せるのは、コマンドごとに出力の先頭 40 行（テストは失敗の節から）で、全体で約 2,800 文字までである。Kiro は 3,000 文字を超えるフックの出力をファイルへ書き出し、先頭だけを示すためである。全文は、理由に載るコマンドを実行して読む。
- shell だけで変えた checkout は、書き込みのツールがその checkout の `frontend/` の下に書くまで検査しない。ファイルを消すだけの変更も記録しない。
- STDIN がない、JSON として読めない、`jq`、`git`、`vp` のどれかがない、セッションの記録がない、`frontend/node_modules` がない checkout、のいずれかのときは検査せずに止める。
- `frontend-check.json` の `timeout`（300 秒）を超えると、Kiro がプロセスを止め、エージェントはそのまま止まる。Kiro は時間切れのフックの出力も終了コードも読まないため、検査が終わらなかったことはエージェントに届かない。
- 負荷の平均が 15 の開発機で、変えたファイル 10 個への `vp lint` に 107 秒、Lint の設定のテストに 75 秒かかった。両方を実行するターンは、終わるまでその分だけ待つ。`timeout` の 300 秒は、この合計の 182 秒に余裕を足した値である。
- スクリプトは `exit 0` だけで終わる。Stop では `exit 1` が「作業を続ける」の意味になるためである。

止めるときは、`.kiro/hooks/frontend-check.json` の 2 つのフックに `"enabled": false` を足す。

自己検査は `bash .kiro/hooks/frontend-check.test.sh` で実行する。
一時のリポジトリと `vp` の代わりのスクリプトで、実行するコマンドと `SYNCKIT_TIMEOUT`、`--fix` を渡さないこと、記録した checkout だけを検査すること、SubagentStop で検査しないこと、worker の打ち切りの扱い、失敗の理由、上限、fail-open を確かめる。
`mktemp` が失敗したときに、自己検査が作業ディレクトリを消さずに止まることも確かめる。

## トリガーごとの出力の扱い

フックの出力がエージェントに届くかは、トリガーと終了コードで決まる。
次の内容は、Kiro のエンジン 3.8.0（`~/.local/share/kiro-cli/kas/<版>/node_modules/@kiro/agent/dist/server/acp-server.js`）の実装から読んだ。

- **共通**：STDIN は `session_id`、`hook_event_name`、`cwd` を持つ JSON で、環境変数 `KIRO_SESSION_ID` にセッションの root conversation が入る。コマンドは workspace のルートで動き、`timeout` の既定は 60 秒である。時間切れのプロセスは止められ、終了コードは効かない。
- **PreToolUse**：STDIN は `tool_name` と `tool_input` も持つ。`exit 2` で拒否し、STDERR を理由にする。`exit 0` の STDOUT は、許可の判断（`hookSpecificOutput` の `permissionDecision`）の JSON として読む。
- **PostFileSave と PostToolUse**：PostFileSave の STDIN は `file_path`（ツールに渡したままのパス）を、PostToolUse の STDIN は `tool_name`、`tool_input`、`tool_response` を持つ。どちらもコマンドの出力と終了コードは効かず、`action` の `type` が `agent` のフックだけが `prompt` をツールの結果に足す。PostFileSave は `matcher` をパスに、PostToolUse はツールの名前に当てる。
- **Stop と SubagentStop**：`exit 0` の STDOUT が `{"decision":"block","reason":"…"}` なら、理由を示してエージェントに作業を続けさせる。`exit 1` は STDERR を理由に作業を続けさせ、それ以外は止める。STDIN は前回の Stop が続けさせたかを持たない（`stop_hook_active` はない）が、Kiro が 1 回のプロンプトにつき 1 回だけ実行する。実行するのは `type` が `command` のフックだけである。

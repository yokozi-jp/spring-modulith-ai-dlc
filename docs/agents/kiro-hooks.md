---
type: Reference
title: Kiro のフック
description: .kiro/hooks のフックについて、PreToolUse フックが拒否する書き込みと git の直接実行、presentation 層への書き込みのあとに示す task api-gen の手順、エージェントがターンを終えるときのフロントエンドの検査、トリガーごとの出力の扱い、判定の範囲、止め方、既知の限界、自己検査を示すリファレンス。エージェントの書き込みや git commit、git push がフックに拒否されたとき、フックの指示や検査の失敗を受け取ったとき、フックや守るパスを変えるときに読む。
tags: [reference, kiro, hooks, agent-skills]
---

# Kiro のフック

`.kiro/hooks/` のフックは、エージェントの操作を止めるか、操作のあとに手順と検査へ導く。
PreToolUse のフック（名前が `block-` で始まるもの）は、エージェントの書き込みや git の直接実行を `exit 2` で拒否し、STDERR に直し方を示す。
`api-gen-reminder` は presentation 層への書き込みのあとに `task api-gen` を促し、`frontend-check` はエージェントがターンを終えるときに、変えたフロントエンドのファイルを検査する。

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

自己検査は `bash .kiro/hooks/block-generated-writes.test.sh` で実行する。
`task skills-check` が最初にこの自己検査を実行するため、`.kiro/` を変えると Lefthook の pre-commit と CI でも動く。

## block-iwe-normalize

`iwe normalize` の通常の実行を拒否する。
hook が止めるのは shell の CLI の経路である。
MCP の経路は `.kiro/settings/mcp.json` の `disabledTools` が止める。
拒否する理由と、意図して実行する手順は [docs文書の作成と変更](../knowledge/documentation-authoring.md)の「破壊的操作」にある。

## block-agent-git

shell のツールが `git commit` か `git push` を直接実行しようとすると拒否し、`task agent-commit`、`task agent-push`、`task agent-wait` を使うよう示す。
この規約の正文と理由は、[エージェントが commit と push をするとき](../tooling/dev-workflow.md)にある。

`.kiro/hooks/block-agent-git.json` が shell のツールの呼び出しを `.kiro/hooks/block-agent-git.sh` に渡し、スクリプトがコマンドの文字列を判定する。
拒否するのは、コマンドの先頭にある `git commit` と `git push` である。
行の先頭、`;`、`&`、`|`、`(`、バッククォート、`$(` の直後を先頭として扱い、環境変数の代入、`sudo`、`env`、git の option（`-C <パス>`、`-c <キー=値>`、`--no-pager`）が間にあっても拒否する。
`git commit-tree`、`git status`、`git log --grep=commit` は通す。

判定の範囲は次のとおり。

- `task agent-commit` と `task agent-push` が内部で呼ぶ git は、ツールの呼び出しではないので、フックは見ない。
- ツールの呼び出しが動くディレクトリは見ない。このリポジトリの外の checkout で `git commit` をしても拒否する。
- STDIN がない、JSON として読めない、`jq` がない（`mise install --locked` で入る）、コマンドの項目がない、のいずれかのときは許可する。
- コマンドを文字列として読むだけで、shell の構文は解析しない。heredoc の本文の行頭にある `git push` は拒否し、`bash -c "git push"` やスクリプトのファイルの中の git は通す。意図した回避は止めず、docs に従うエージェントを正しい手順へ導くためのフックである。
- `task agent-push` が行うのは通常の push だけで、force push の手順はない。`.kiro/kiro-permissions.yaml` も `git push *--force*` を拒否する。外から入れたスキルの playbook に `git push --force-with-lease` を指示する記述（`.kiro/skills/poteto-mode/playbooks/shipping.md` など）があるが、履歴の書き換えが要る場面では止めて利用者に報告する（[RGDD の開発フロー](rgdd.md)）。

自己検査は `bash .kiro/hooks/block-agent-git.test.sh` で実行する。
`task skills-check` がこの自己検査も実行するため、`.kiro/` を変えると Lefthook の pre-commit と CI でも動く。

## api-gen-reminder

エージェントが `backend/src/main/java/**/presentation/` の Java ファイル（Controller、request と response の DTO）を書き込むと、`task api-gen` の実行と[APIを変更する](../web-api/runbook-api-change.md)の手順を促す指示を、書き込みのツールの結果に足す。
書き込みは止めない。

`.kiro/hooks/api-gen-reminder.json` の PostFileSave フックが、`matcher` の正規表現を書き込んだファイルのパスに当て、一致したら `action` の `prompt` を足す。
Kiro はツールに渡したままのパスで判定するため、`matcher` は相対パスと、別の worktree の絶対パスの両方に一致させている。
PostFileSave のコマンドの出力はエージェントに届かないので、このフックはスクリプトを持たない（[トリガーごとの出力の扱い](#トリガーごとの出力の扱い)）。

判定の範囲は次のとおり。

- 書き込み、追記、置換のツールが書いたファイルだけを判定する。shell のリダイレクト、rename や move のツールが加える編集、ファイルの削除は判定しない。
- 一致した書き込みのたびに指示を足すので、DTO を続けて変えると同じ指示が続けて出る。
- presentation の外にある `OpenApiConfig` の変更でも契約は変わるが、判定しない。再生成を忘れた契約は、CI の `task be-openapi-check` が検出する。

止めるときは、`.kiro/hooks/api-gen-reminder.json` のフックに `"enabled": false` を足す。

自己検査は `bash .kiro/hooks/api-gen-reminder.test.sh` で実行する。
Kiro と同じ JavaScript の正規表現で `matcher` を当て、リポジトリのすべての Controller と presentation の Java ファイルに一致し、application 層やテストのファイルに一致しないことを確かめる。

## frontend-check

エージェントがターンを終えるとき、変えたフロントエンドのファイルに `vp lint` を実行し、Lint の設定か feature の配置を変えていれば Lint の設定のテストも実行する。
失敗したら、失敗したコマンドと出力を理由にして、エージェントに作業を続けさせる。
`--fix` は渡さず、ファイルを書き換えない。

`.kiro/hooks/frontend-check.json` の Stop フック（セッション）と SubagentStop フック（サブエージェント）が `.kiro/hooks/frontend-check.sh` を実行する。
スクリプトは、対象の checkout ごとに `frontend/` の下の変更（`git diff HEAD` と未追跡のファイル）を集め、`frontend` で次を実行する。

- `vp lint -f agent <変えたファイル>`：JavaScript と TypeScript のファイルだけを渡し、削除したファイルは渡さない。生成物と `lint/fixtures/**` は、`vite.config.ts` の `ignorePatterns` で外れる。
- `vp test run --dir lint --exclude '**/fixtures/**' lint-config feature-layout`：`frontend/lint/**` か `frontend/vite.config.ts` を変えたとき。
- `vp test run --dir lint --exclude '**/fixtures/**' feature-layout`：`frontend/apps/*/src/features/` の下でファイルを追加、削除、rename したとき。

対象の checkout は、フックを読んだ checkout と、同じセッションが書き込んだ同じリポジトリの worktree である。
セッションは main の worktree で動き、ファイルは自分の worktree で変えることが多い（[開発ワークフロー](../tooling/dev-workflow.md)の「git worktreeで作業するとき」）。
そのため、同じ JSON の PostFileSave フック `frontend-check-record` が、`frontend/` の下に書き込んだファイルの git のルートを `~/.local/state/kiro-hooks/frontend-check/<KIRO_SESSION_ID>` に記録し、終わりのフックがそれを読む。
7 日より古い記録は、終わりのフックが消す。

Kiro は Stop と SubagentStop のフックを、1 回のプロンプトにつき 1 回だけ実行する。
失敗を返して作業を続けたあとにもう一度ターンを終えるときは、フックが動かずにそのまま止まる。
直っていない失敗は、次のプロンプトの終わりにもう一度返る。

判定の範囲は次のとおり。

- 理由に載せるのは、コマンドごとに出力の先頭 40 行（テストは失敗の節から）で、全体で約 2,800 文字までである。Kiro は 3,000 文字を超えるフックの出力をファイルへ書き出し、先頭だけを示すためである。全文は、理由に載るコマンドを実行して読む。
- shell だけで変えた別の worktree は、書き込みのツールがその worktree に書くまで検査しない。
- STDIN がない、JSON として読めない、`jq`、`git`、`vp` のどれかがない、`frontend/node_modules` がない checkout、のいずれかのときは検査せずに止める。`frontend-check.json` の `timeout`（240 秒）を超えると、Kiro がプロセスを止め、エージェントはそのまま止まる。
- Lint の設定のテストは数十秒から 1 分余りかかる。Lint の設定を変えたターンは、終わるまでその分だけ待つ。
- スクリプトは `exit 0` だけで終わる。Stop と SubagentStop では `exit 1` が「作業を続ける」の意味になるためである。

止めるときは、`.kiro/hooks/frontend-check.json` の 3 つのフックに `"enabled": false` を足す。

自己検査は `bash .kiro/hooks/frontend-check.test.sh` で実行する。
一時のリポジトリと `vp` の代わりのスクリプトで、実行するコマンド、`--fix` を渡さないこと、worktree の記録、失敗の理由、上限、fail-open を確かめる。

## トリガーごとの出力の扱い

フックの出力がエージェントに届くかは、トリガーと終了コードで決まる。
次の内容は、Kiro のエンジン 3.8.0（`~/.local/share/kiro-cli/kas/<版>/node_modules/@kiro/agent/dist/server/acp-server.js`）の実装から読んだ。

- **共通**：STDIN は `session_id`、`hook_event_name`、`cwd` を持つ JSON で、環境変数 `KIRO_SESSION_ID` にセッションの root conversation が入る。コマンドは workspace のルートで動き、`timeout` の既定は 60 秒である。時間切れのプロセスは止められ、終了コードは効かない。
- **PreToolUse**：STDIN は `tool_name` と `tool_input` も持つ。`exit 2` で拒否し、STDERR を理由にする。`exit 0` の STDOUT は、許可の判断（`hookSpecificOutput` の `permissionDecision`）の JSON として読む。
- **PostFileSave と PostToolUse**：PostFileSave の STDIN は `file_path`（ツールに渡したままのパス）を、PostToolUse の STDIN は `tool_name`、`tool_input`、`tool_response` を持つ。どちらもコマンドの出力と終了コードは効かず、`action` の `type` が `agent` のフックだけが `prompt` をツールの結果に足す。PostFileSave は `matcher` をパスに、PostToolUse はツールの名前に当てる。
- **Stop と SubagentStop**：`exit 0` の STDOUT が `{"decision":"block","reason":"…"}` なら、理由を示してエージェントに作業を続けさせる。`exit 1` は STDERR を理由に作業を続けさせ、それ以外は止める。STDIN は前回の Stop が続けさせたかを持たない（`stop_hook_active` はない）が、Kiro が 1 回のプロンプトにつき 1 回だけ実行する。実行するのは `type` が `command` のフックだけである。

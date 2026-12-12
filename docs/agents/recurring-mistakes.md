---
type: Reference
title: 繰り返した誤りと、それを止める検査
description: エージェントが繰り返した誤りと、それを止める検査の対応表。誤りを直されたとき、`/correct` を実行するとき、検査を足すか強めるときに読む。
tags: [reference, agents, continuous-improvement]
---

# 繰り返した誤りと、それを止める検査

誤りを直されたら、この表に行を足すか、既にある行の検査を上の層へ強める。
層の優先順位は `/correct` に従い、`/correct` はこの表を規則の表として使う（[Grill Driven Development の開発フロー](grill-driven-development.md)の「振り返り」）。

- docs が、無い検査や改名前の検査の名前を「〜で検査：」に書く：backend は `DocsReferenceTest`、frontend は `frontend/lint/docs-rule-claims.test.js`
- ファイルを移したのに、docs、スキル、steering が古い `backend/src/` のパスを指す：`DocsReferenceTest`
- ファイルを移したのに、docs、スキル、検査が古い `e2e/` のパスを指す：`frontend/lint/docs-e2e-paths.test.js`
- `frontend/apps/web/e2e/` の直下にファイルを置く、役割と違うディレクトリへ置く、逆向きに import する：`frontend/lint/e2e-layout.test.js`
- docs の文を、句点の後に空白を挟んで（iwe create が作る形で、docs の全体）、または空白なしで続けて（比較の起点から足した行だけ）、同じ行に書く：`task okf-check` の `sentence-per-line-check`
- 削除した識別子が docs、スキル、steering、`AGENTS.md` に残る：`tooling/removed-names/check.sh`（消した名前は `names.txt` に足す）
- `task okf-check` が通るのに、commit の markdownlint（表の列の幅、リストの前後の空行）で落ちる：`task okf-check` が `lint-md` を含む
- ADR の番号の重複、索引の欠落：`task okf-check` の `adr-lint`
- スキルを変えたのに `skills-lock.json` の hash が古い：`task skills-check`
- 適用した Liquibase の changeset を書き換える（コメントだけでも）：`task applied-changesets-check`（pre-push と Backend CI）
- docs の 「PMD で検査：<規則>」 が ruleset に無い規則を指す：`DocsReferenceTest`
- 同じ PMD の規則を、ruleset を直さずに何か所も `@SuppressWarnings` で抑止する：［テスト で検査：PmdSuppressionLimitTest］
- 検査が、確かめる対象に届く前に通る（書き出しなし、受け口の起動前、非 ASCII で切れるパス、検査の単位より粗い和集合で照合する、読む対象がなくても通る）：検査ごとに `tooling/<検査>/test.sh` が壊した入力で落ちることを確かめる（`tooling/openapi-drift/test.sh`、`tooling/otel-collector-check/test.sh`、`tooling/steering-check/test.sh`、`tooling/ci-gate-check/test.sh`、`tooling/dast-valid-inputs-check/test.sh`）
- ArchUnit の規則が対象のクラスなしで通る：［テスト で検査：EmptyArchRulesTest］（`ALLOWED_EMPTY` に理由の行がなければ落ちる）
- workflow の `paths:` と `changed.sh` の引数が、job が呼ぶタスクの定義ファイル（`taskfile/*.yml`、ルートの `Taskfile.yml`）、job が直接実行するかタスクが実行する `tooling/` の下の道具、道具の版のファイルを入れ忘れ、そのファイルだけを変えた PR で検査が動かない：`task ci-gate-check`（job ごとに照合する）
- docs のリンクが `docs/` の外の存在しないファイルを指す（宛先を改名、削除した Pull Request を含む）：`task okf-check` の `docs-links-check`（`static-analysis.yml` でも毎回動く）
- docs が、このテンプレートの Issue、PR、commit を URL や `#番号` で指して出典を示す（派生のリポジトリで指す先がなくなる）：`task okf-check` の `docs-links-check`（既存の違反は `tooling/docs-links/self-reference-baseline.txt` に行数で載り、増減で失敗する、規則は `docs/knowledge/documentation-authoring.md` の「出典の書き方」）
- 集約を保存する Repository を足したのに、`formal-verify-aggregate-write` の `covered-files.txt` へ足さない：`AggregateWriteSkillTest`
- 検証スキルのモデルが写すコードを変えたのに、モデルを読み直さず同期の記録を古いまま残す：`tooling/formal-verify/sync-check.sh`（各スキルの `covered-files.txt` を使い、`task formal-verify-sync` が pre-push と CI の `check-gate` で流れる）
- pass を期待する TLC の設定が、何も検査しないか、どの変異にも使われない：`tooling/formal-verify/check.sh` と `mutants.py` の `UNTESTED`（`task formal-verify`）
- Web 専用の設定（`HttpSecurity` を要求する `SecurityConfig` など）が、Web のない起動（手での 1 回の再投入）で組み上がらない：［テスト で検査：ResubmitOnceStartupTest］
- `apps/web` で、`packages/ui` の部品が持つ状態の class（`group-data-[state=collapsed]:*` など）を手書きして写す：`restrictedAppClasses`（`task fe-check` で検査し、行の部品は `SidebarIdentity`）
- `apps/web` で、shadcn の部品がある素の要素（`input`、`select`、`label`、`fieldset`、表の要素）を書く：`ui-composition/no-raw-element`（`task fe-check`）
- main の worktree で、ブランチを切る前にファイルを編集し、あとから `git switch -c` が拒否される：PreToolUse フック `block-main-worktree-writes`（`.kiro/hooks/block-main-worktree-writes.test.sh`）
- フロントエンドの設定を変えたのに、`fe-knip` と `fe-storybook-build` が CI の `fe-verify` だけで落ちる：pre-push の `frontend-test-build`（`lefthook.yml`）が `task fe-knip` と `task fe-storybook-build` も流す
- route を足したのに、その画面の story（`apps/web/storybook/screens.stories.tsx`）を足さない：`apps/web/storybook/screens.test.ts`（`task fe-coverage`）
- `packages/ui` に部品を足したのに、story を足さない：`frontend/lint/workspace-layout.test.js`（部品を story が使っているか）
- story の `meta` に `component` がない、`title` を書く、story 名が PascalCase でない：`eslint-plugin-storybook`（`task fe-check`、`frontend/lint/lint-config.test.js` の fixture）
- lint の fixture を vitest が実行し、fixture の中身が書き換わる：`frontend/vite.config.ts` の `test.exclude`
- frontend で `/// <reference types="node" />` を書き、手元ではルートの `node_modules` で通り CI で TS2688 になる：oxlint の `typescript/triple-slash-reference`
- 同じ道具やイメージの版を複数のファイルに手で書き、1か所だけ上げる：`task lint-pinned-versions`（版を書く場所を足したら `tooling/pinned-versions/pins.tsv` に足す）
- テストが開発用の代表データ（`TenancySeeds`）に依存し、代表データの値や件数を変えるとテストが落ちる：`TestConventionsArchTest` の `devSeedDataIsUsedOnlyByLocalDataSeeder`（テストが要る行は、そのテストが入れる）
- frontend で、同じ種類のファイルが同じ理由で同じ規則をコメントで止め続け、`vite.config.ts` の override にしない：`frontend/lint/disable-reason.test.js`

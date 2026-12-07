---
type: ADR
title: 'ADR-150: Taskfile を領域ごとに分け、CI の起動条件を各検査が読む入力に絞る'
description: Taskfile.yml を taskfile/ の領域ごとのファイルに分けて workflow の paths を絞り、Trivy、dep-scan、zizmor、Semgrep、CodeQL、agent-git-test、test-slot-test を入力が変わった PR だけで動かし、絞り漏れを ci-gate-check で止める決定。
tags: [adr, ci, github-actions, taskfile, cost]
---

# ADR-150: Taskfile を領域ごとに分け、CI の起動条件を各検査が読む入力に絞る

## Status

Proposed

## Date

2026-12-07

## Context

PR の CI は、変更と関係のない検査も動かしていた。
2026-12 に実行した PR の `gh pr checks` で、runner の時間を測った。

| PR   | 変更                           | 関係のない検査（runner の秒）                                                                    |
| ---- | ------------------------------ | ------------------------------------------------------------------------------------------------ |
| #885 | docs、tooling、`Taskfile.yml`  | backend の test 408 と lint 69、E2E 468、ZAP 440、frontend 113、mutation 41 など。合計で約 1,500 |
| #860 | docs だけ                      | dep-scan 237、Trivy 104、Semgrep 46、agent-git-test 44、test-slot-test 20 など。合計で約 500     |
| #886 | `backend/settings.gradle` だけ | dep-scan（frontend）97、Trivy（frontend）44、CodeQL の javascript-typescript 64                  |

原因は 2 つある。

- `Taskfile.yml`（2,051 行）が、backend-ci、frontend-ci、E2E、mutation、DAST、okf-validate などの `paths` に入っている。
  直近 100 コミットのうち 26 件が `Taskfile.yml` を触る。
  docs や tooling の変更でも、タスクを 1 つ直せば重い検査がすべて動く。
- Trivy、dep-scan、zizmor、Semgrep、agent-git-test、test-slot-test は、どの PR でも動く。
  CodeQL は `docs/**` と `**/*.md` だけを除き、言語ごとの絞りがない。

[ADR-087](ADR-087-gate-required-checks-with-single-aggregate-job.md) の時点では、Trivy の絞りは別の Issue に回した。
`CI gate` はジョブ単位の skip を成功として扱うので（呼ばれる workflow の中のジョブが skip されても、呼ぶ側のジョブは success になる）、絞っても必須チェックは待ち続けない。

## Decision

- `Taskfile.yml` を、共通の `vars`、入口のタスク、複数の領域が呼ぶ内部タスクだけにし、残りを `taskfile/<領域>.yml`（14 ファイル）へ分ける。
  `includes:` に `flatten: true` と `dir: .` を付け、タスク名と作業ディレクトリは変えない。
  分割は、定義を変えない移動にとどめる。
  複数の領域が呼ぶ内部タスク（`_ensure-test-env` など）は、どの workflow の `paths:` にも入るルートに置く。
  領域のファイルに置くと、無関係な検査がそのファイルの変更で動く。
- job が `run` で呼ぶタスクと、そのタスクが呼ぶタスクを定義したファイル、job が直接実行するかタスクが実行する `tooling/` の下の道具、ルートの `Taskfile.yml` を、workflow の `paths:` と、その job を絞る `changed.sh` の引数に入れる。
  足りないファイルは `tooling/ci-gate-check` が job ごとに失敗にする。
  `changed.sh` を複数回呼ぶ `changes` ジョブは、step の `id` ごとに出力を分け、job の `if` が参照する出力の引数と照合する。
  `changed.sh` と `ci.yml` から呼ばれない `api-contract.yml` の判定も、同じ `changed.sh` に寄せる。
- Trivy と dep-scan は、frontend と backend に分け、依存の宣言と lockfile、dep-scan を呼ぶタスクのファイルが変わった PR だけで動かす。
  Trivy には週 1 回の schedule を足し、依存を変えない間に公開された脆弱性を Code Scanning へ出す。
  dep-scan は検出でジョブを失敗させず artifact にだけ残す（[ADR-095](ADR-095-scan-dependencies-with-dep-scan-alongside-trivy.md)）ので、schedule を足さない。
- zizmor は `.github/` と `mise.toml` が変わった PR だけで動かす。
- Semgrep は `**/*.md` だけの PR で動かさない。
- agent-git-test と test-slot-test は、`tooling/agent-git/`、`tooling/test-slot/`、`taskfile/agent.yml`、`docker/compose-test.yml`、`docker/keycloak/realm.json` などの入力が変わった PR だけで動かす。
- `static-analysis.yml` の `duplicates`（jscpd、lefthook の glob と導入、docs のリンク）と `taskfile`（`lint-taskfile`、`lint-pinned-versions`、`lint-scratch-git`）は、変更のパスによらず毎回動かす。
- CodeQL は、言語ごとに入力（`backend/**` と `*.java`、JS と TS の拡張子、`.github/workflows/**`）が変わったときだけ解析する。
  `changes` ジョブが言語の一覧の matrix を作り、空なら `analyze` を飛ばす。
  Draft を飛ばす `if` は `changes` が持ち、`analyze` は `needs` で引き継ぐ。
  schedule では全言語を解析する。
- main への push と schedule は、判定を `true` に倒し、すべて動かす（`changed.sh` の既存の挙動）。
- `changed.sh` に、`!` で始まる除外の glob を足す。

`ci.yml` の変更は、従来どおり、判定を `true` にする。
ルートの `Taskfile.yml` は、今までどおり、各 workflow の `paths:` に残す。

## Consequences

### Positive

- #885 のような docs と tooling だけの変更で、backend、frontend、E2E、DAST、mutation が動かない。
- docs だけの PR で、Trivy、dep-scan、Semgrep、agent-git-test、test-slot-test が動かない（#860 で約 500 秒）。
- backend だけの PR で、frontend の Trivy、dep-scan、CodeQL の javascript-typescript が動かない（#886 で約 200 秒）。
- 絞り漏れは、`task ci-gate-check` の自己検査と本検査が、job ごとに止める。
  `Taskfile.yml` を分けたあとも、呼ぶタスクの定義ファイルやそのタスクが実行する道具の書き忘れが、黙って検査を落とすことはない。

### Negative

- 依存を変えない PR では Trivy と dep-scan が動かないので、PR の時点では、新しく公開された脆弱性が見えない。
  Trivy は週次の schedule と main への push で、dep-scan は main への push で見る。
- `taskfile/` の領域をまたぐ呼び出しがあると、呼び先のファイルの変更でも呼び元の検査が動く（例：frontend-ci は `taskfile/api.yml` でも動く）。
- ルートの `Taskfile.yml` の変更（共通の `vars`、`includes:`）は、全部の検査を動かす。
- `ci-gate-check` は、`run` と `cmds` の行頭か `;`、`&&`、`||`、`(` の直後の `task <名前>` と、タスクの `task:`、`deps:` を読む。
  `echo` の文字列と `desc` の中の `task` は読まない。
  スクリプトの中から `task` を呼ぶ形は見えない。
- push の `paths:` と `changed.sh` の引数の二重管理は残る。
  両方が同じ一覧であることは `ci-gate-check` が見る。
  一覧を 1 か所にまとめる案は、ADR-087 が後回しにした差分判定の集約と合わせて、別の判断にする。
- `**/*.md` だけを変える PR は、Semgrep の対象外になる。
  `p/secrets` の検出は betterleaks が毎回見る。
- `docs/**` の下のスクリプト（`docs/local-env-setup/` の `*.sh` など）だけを変える PR は、CodeQL の対象外のままである（ADR-143）。
  週次の schedule と、Semgrep が見る。

### Neutral

- ADR-087 の Neutral にある「Trivy は docs だけの PR でも走る。
  path filter 化は別の Issue で判断する」は、この ADR で解消する。
- 効果は、実装後の Pull Request の `gh pr checks` で、同じ種類の変更の runner の時間と比べて測る。

## Alternatives Considered

### Taskfile を分けず、差分に含まれるタスク名で判定する

- **Description**：`Taskfile.yml` の差分から、変わったタスクの名前を取り、そのタスクを呼ぶ workflow だけを動かす。
- **Pros**：ファイルを分けずに済む。
- **Cons**：タスクは `task:` で互いを呼び、変数や共通の `vars` の変更も効く。
  名前から呼び元をたどる仕組みが要り、見落としは黙って検査を落とす。

### `Taskfile.yml` を `paths:` から外す

- **Description**：タスクの変更では CI を動かさない。
- **Pros**：最も単純である。
- **Cons**：タスクを壊した PR が、CI で見つからない。
  lefthook の pre-push が代わりになるのは、手元で検査を流した場合だけである。

### Trivy と dep-scan を PR で動かさず、schedule だけにする

- **Description**：依存の変更も含めて、PR では動かさない。
- **Pros**：PR の runner の時間が最も減る。
- **Cons**：依存を上げる PR（Renovate、Dependabot）で、脆弱性が merge の前に見えない。

## References

- [ADR-083: CodeQL を advanced setup で管理し、build-mode を明示する](ADR-083-manage-codeql-as-advanced-setup-with-explicit-build-mode.md)
- [ADR-087: 必須チェックを集約ジョブ CI gate を中心にまとめる](ADR-087-gate-required-checks-with-single-aggregate-job.md)
- [ADR-095: 依存関係の脆弱性検査に OWASP dep-scan を Trivy と並べて加える](ADR-095-scan-dependencies-with-dep-scan-alongside-trivy.md)
- [ADR-143: 重複する実行を省いて GitHub Actions の実行時間を減らす](ADR-143-cut-github-actions-minutes-by-skipping-redundant-runs.md)
- [Taskfile の書き方](../tooling/taskfile.md)

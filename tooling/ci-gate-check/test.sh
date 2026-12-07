#!/usr/bin/env bash
# test.sh: 小さな workflow の木を作って、ci-gate-check.py と gate.sh の終了コードとメッセージを確かめる。
# Run: bash tooling/ci-gate-check/test.sh (task ci-gate-check が本検査の前に実行する)

set -u

dir="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
out="$(mktemp)"
trap 'rm -rf "$tmp" "$out"' EXIT
failures=0

# expect <名前> <終了コード> <出力に含まれる文字列> <コマンド...>
expect() {
  local name="$1" code="$2" needle="$3"
  shift 3
  "$@" > "$out" 2>&1
  local actual=$?
  if [ "$actual" -ne "$code" ] || ! grep -qF -- "$needle" "$out"; then
    echo "FAIL: $name (終了コード $actual、期待 $code、期待する出力: $needle)"
    sed 's/^/  | /' "$out"
    failures=$((failures + 1))
  else
    echo "ok: $name"
  fi
}

# 通る木を作る。ケースごとにコピーして一か所だけ壊す。
base="$tmp/base"
mkdir -p "$base"
cat > "$base/ci.yml" <<'YAML'
name: CI
on:
  pull_request:
jobs:
  backend:
    uses: ./.github/workflows/backend.yml
  gate:
    name: CI gate
    if: always()
    needs: [backend]
    runs-on: ubuntu-latest
    steps:
      - run: "true"
YAML
cat > "$base/backend.yml" <<'YAML'
name: Backend
on:
  push:
    paths:
      - 'a/**'
      - 'mise.toml'
      - 'mise.lock'
      - '.github/actions/setup-mise/**'
      - 'b.yml'
  workflow_call:
concurrency:
  group: backend-${{ github.workflow }}-${{ github.ref }}
jobs:
  changes:
    runs-on: ubuntu-latest
    outputs:
      run: ${{ steps.filter.outputs.run }}
    steps:
      - name: Detect changed paths
        id: filter
        run: |
          bash tooling/ci-changes/changed.sh \
            'a/**' \
            'mise.toml' \
            'mise.lock' \
            '.github/actions/setup-mise/**' \
            'b.yml'
  test:
    needs: changes
    if: needs.changes.outputs.run == 'true'
    runs-on: ubuntu-latest
    steps:
      - uses: ./.github/actions/setup-mise
      - run: "true"
YAML
cat > "$base/e2e.yml" <<'YAML'
name: E2E
on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review]
jobs:
  e2e:
    if: github.event.pull_request.draft != true && !startsWith(github.head_ref, 'release-please--') && !startsWith(github.head_ref, 'renovate/kiro-cli-')
    runs-on: ubuntu-latest
    steps:
      - run: "true"
YAML
printf '# 理由つきの除外\ne2e.yml\t必須にしない\n' > "$tmp/excluded.tsv"

# case_dir <名前>: base を複製した木のパスを返す
case_dir() {
  rm -rf "$tmp/$1" && cp -r "$base" "$tmp/$1"
  echo "$tmp/$1"
}
# Taskfile の fixture。a-run は b-step を呼び、文字列の中の task は呼び出しではない。
mkdir -p "$tmp/tf/taskfile"
cat > "$tmp/tf/Taskfile.yml" <<'YAML'
version: "3"
includes:
  a: {taskfile: taskfile/a.yml, flatten: true, dir: .}
  b: {taskfile: taskfile/b.yml, flatten: true, dir: .}
  c: {taskfile: taskfile/c.yml, flatten: true, dir: .}
tasks:
  top:
    cmds: ["true"]
YAML
cat > "$tmp/tf/taskfile/a.yml" <<'YAML'
version: "3"
tasks:
  a-run:
    desc: task c-only を説明に書いても呼び出しではない
    cmds:
      - task: b-step
      - echo "task c-only を実行してください"
YAML
printf 'version: "3"\ntasks:\n  b-step:\n    aliases: [b-alias]\n    cmds:\n      - echo hi\n      - bash tooling/example/check.sh\n' > "$tmp/tf/taskfile/b.yml"
printf 'version: "3"\ntasks:\n  c-only:\n    cmds:\n      - echo hi\n' > "$tmp/tf/taskfile/c.yml"
check() { python3 "$dir/ci-gate-check.py" "$1" "${2:-$tmp/excluded.tsv}" "${3:-$tmp/tf/Taskfile.yml}"; }

expect "揃った木は通る" 0 "ci-gate-check OK" check "$base"

d="$(case_dir no-jobs)"
printf 'name: CI\non:\n  pull_request:\n' > "$d/ci.yml"
expect "jobs のない ci.yml は traceback ではなくメッセージで失敗" 1 "jobs がありません" check "$d"

d="$(case_dir renamed-job)"
sed -i 's/^  backend:/  api:/; s/needs: \[backend\]/needs: [api]/' "$d/ci.yml"
expect "呼ぶジョブの id が workflow の stem と違うと失敗" 1 "ジョブ api は、呼ぶ backend.yml" check "$d"

d="$(case_dir missing-needs)"
sed -i 's/needs: \[backend\]/needs: []/' "$d/ci.yml"
expect "gate の needs にないジョブを見つける" 1 "backend が gate の needs にありません" check "$d"

d="$(case_dir no-always)"
sed -i '/if: always()/d' "$d/ci.yml"
expect "gate の if: always() がないと失敗" 1 "if: always() がありません" check "$d"

d="$(case_dir uncalled)"
cp "$d/e2e.yml" "$d/lint.yml"
expect "呼ばれず除外もない pull_request の workflow を見つける" 1 "lint.yml は pull_request で動きますが" check "$d"

d="$(case_dir paths-drift)"
sed -i "s|^            'b.yml'\$|            'c.yml'|" "$d/backend.yml"
expect "push の paths: と changed.sh の引数が違うと失敗" 1 "push の paths: と changed.sh の引数が違います" check "$d"

d="$(case_dir toolchain)"
sed -i "/'mise.lock'/d" "$d/backend.yml"
expect "setup-mise を使うのに mise.lock で走らないと失敗" 1 "push の paths:に ['mise.lock'] がありません" check "$d"

d="$(case_dir banned-setup-task)"
sed -i 's|^      - run: "true"$|      - uses: go-task/setup-task@v2\n      - run: "true"|' "$d/backend.yml"
expect "mise.lock を通さない setup-task を使うと失敗" 1 "go-task/setup-task@v2 を使っています" check "$d"

d="$(case_dir banned-setup-java)"
sed -i 's|^      - run: "true"$|      - uses: actions/setup-java@v5\n      - run: "true"|' "$d/backend.yml"
expect "mise.lock を通さない setup-java を使うと失敗" 1 "actions/setup-java@v5 を使っています" check "$d"

d="$(case_dir on-list)"
printf 'name: Push\non: [push]\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: "true"\n' > "$d/push.yml"
expect "on: [push] の workflow でも traceback にならない" 0 "ci-gate-check OK" check "$d"

d="$(case_dir double-run)"
sed -i 's/^  workflow_call:/  pull_request:\n  workflow_call:/' "$d/backend.yml"
expect "呼ばれる側が pull_request でも動くと失敗" 1 "backend.yml は ci.yml から呼ばれるのに pull_request でも動きます" check "$d"

d="$(case_dir not-callable)"
sed -i '/workflow_call:/d' "$d/backend.yml"
expect "呼ばれる側に workflow_call がないと失敗" 1 "backend.yml に workflow_call がありません" check "$d"

d="$(case_dir shared-group)"
sed -i 's/group: .*/group: ${{ github.workflow }}-${{ github.ref }}/' "$d/backend.yml"
expect "concurrency の group に stem がないと失敗" 1 "backend- で始まっていません" check "$d"

d="$(case_dir renamed-gate)"
sed -i 's/name: CI gate/name: Gate/' "$d/ci.yml"
expect "gate の name が CI gate でないと失敗" 1 "name が 'CI gate' ではありません" check "$d"

d="$(case_dir no-draft-guard)"
sed -i '/^    if: /d' "$d/e2e.yml"
expect "Draft を飛ばす workflow の job に if がないと失敗" 1 "e2e.yml の e2e の if が" check "$d"

d="$(case_dir draft-guard-needs)"
printf '  report:\n    needs: e2e\n    if: needs.e2e.result == '"'"'success'"'"'\n    runs-on: ubuntu-latest\n    steps:\n      - run: "true"\n' >> "$d/e2e.yml"
expect "Draft を飛ばす job に needs する job は、if が状態関数を使わなければ通る" 0 "ci-gate-check OK" check "$d"

d="$(case_dir draft-guard-always)"
printf '  report:\n    needs: e2e\n    if: always()\n    runs-on: ubuntu-latest\n    steps:\n      - run: "true"\n' >> "$d/e2e.yml"
expect "Draft を飛ばす job に needs しても、if が always() なら失敗" 1 "e2e.yml の report の if が" check "$d"

d="$(case_dir draft-guard-or)"
sed -i "s|^    if: \\(github.event.pull_request.draft != true .*\\)\$|    if: \\1 \\|\\| true|" "$d/e2e.yml"
expect "Draft を飛ばす if に ' || ...' を足すと失敗" 1 "e2e.yml の e2e の if が" check "$d"

d="$(case_dir no-ready-for-review)"
sed -i 's/, ready_for_review//' "$d/e2e.yml"
expect "Draft を飛ばす workflow に ready_for_review がないと失敗" 1 "e2e.yml の pull_request の types に ready_for_review がありません" check "$d"

d="$(case_dir no-pull-request)"
sed -i '/^  pull_request:/d; s/^on:/on: {push: }/' "$d/ci.yml"
expect "ci.yml が pull_request で動かないと失敗" 1 "ci.yml が pull_request で動きません" check "$d"

# 2 つの job が、それぞれ別の changed.sh の呼び出し（step の id と outputs）で絞られる workflow を作る。
# scoped_workflow <first の呼び出しの引数> <second の呼び出しの引数> <first の job の run> <second の job の run>
scoped_workflow() {
  cat <<YAML
name: Backend
on:
  workflow_call:
concurrency:
  group: backend-\${{ github.workflow }}-\${{ github.ref }}
jobs:
  changes:
    runs-on: ubuntu-latest
    outputs:
      first: \${{ steps.first.outputs.run }}
      second: \${{ steps.second.outputs.run }}
    steps:
      - id: first
        run: bash tooling/ci-changes/changed.sh $1
      - id: second
        run: bash tooling/ci-changes/changed.sh $2
  one:
    needs: changes
    if: needs.changes.outputs.first == 'true'
    runs-on: ubuntu-latest
    steps:
      - uses: ./.github/actions/setup-mise
      - run: $3
  two:
    needs: changes
    if: needs.changes.outputs.second == 'true'
    runs-on: ubuntu-latest
    steps:
      - uses: ./.github/actions/setup-mise
      - run: $4
YAML
}
mise_args="'mise.toml' 'mise.lock' '.github/actions/setup-mise/**'"
d="$(case_dir scoped-ok)"
scoped_workflow "'a/**' $mise_args" "'b/**' $mise_args" "'true'" "'true'" > "$d/backend.yml"
expect "changed.sh を複数回呼ぶ workflow は、job ごとに道具の版のファイルがあれば通る" 0 "ci-gate-check OK" check "$d"

d="$(case_dir scoped-toolchain)"
scoped_workflow "'a/**'" "'b/**' $mise_args" "'true'" "'true'" > "$d/backend.yml"
expect "別の呼び出しに道具の版のファイルがあっても、その job を絞る呼び出しになければ失敗" 1 "changed.sh の引数（one）に" check "$d"

# タスクの定義ファイルが paths と changed.sh の引数にあることの検査。a-run が b-step を呼ぶので、a-run を呼ぶ job は Taskfile.yml、a.yml、b.yml で動く。
# backend_with <呼ぶ task> <paths と changed.sh の引数に入れるファイル>...
backend_with() {
  local task_name="$1" push="" args="" f
  shift
  for f in "$@"; do
    push="$push      - '$f'"$'\n'
    args="$args '$f'"
  done
  cat <<YAML
name: Backend
on:
  push:
    paths:
      - 'mise.toml'
      - 'mise.lock'
      - '.github/actions/setup-mise/**'
$push  workflow_call:
concurrency:
  group: backend-\${{ github.workflow }}-\${{ github.ref }}
jobs:
  changes:
    runs-on: ubuntu-latest
    outputs:
      run: \${{ steps.filter.outputs.run }}
    steps:
      - id: filter
        run: bash tooling/ci-changes/changed.sh 'mise.toml' 'mise.lock' '.github/actions/setup-mise/**'$args
  test:
    needs: changes
    if: needs.changes.outputs.run == 'true'
    runs-on: ubuntu-latest
    steps:
      - uses: ./.github/actions/setup-mise
      - run: task $task_name
YAML
}

d="$(case_dir task-in-paths)"
backend_with a-run Taskfile.yml taskfile/a.yml taskfile/b.yml 'tooling/example/**' > "$d/backend.yml"
expect "呼ぶ task の定義と道具が paths と changed.sh にあれば通る。echo の文字列と desc の中の task c-only は呼び出しと数えない" 0 "ci-gate-check OK" check "$d"

d="$(case_dir task-missing-tool)"
backend_with a-run Taskfile.yml taskfile/a.yml taskfile/b.yml > "$d/backend.yml"
expect "task が呼ぶ task の tooling の下の道具が paths にないと失敗" 1 "backend.yml の test が実行する道具 tooling/example/** がpush の paths:にありません" check "$d"

d="$(case_dir task-missing-tool-args)"
backend_with a-run Taskfile.yml taskfile/a.yml taskfile/b.yml > "$d/backend.yml"
sed -i "/^  workflow_call:/i\      - 'tooling/example/**'" "$d/backend.yml"
expect "task が使う tooling の下の道具が changed.sh の引数にないと失敗" 1 "backend.yml の test が実行する道具 tooling/example/** がchanged.sh の引数（test）にありません" check "$d"

d="$(case_dir direct-tool-missing)"
backend_with c-only Taskfile.yml taskfile/c.yml > "$d/backend.yml"
sed -i 's|run: task c-only|run: bash tooling/direct/check.sh|' "$d/backend.yml"
expect "job が直接使う tooling の下の道具が paths と changed.sh にないと失敗" 1 "backend.yml の test が実行する道具 tooling/direct/** がpush の paths:にありません" check "$d"

d="$(case_dir task-glob)"
backend_with a-run Taskfile.yml 'taskfile/*.yml' 'tooling/example/**' > "$d/backend.yml"
expect "taskfile/*.yml でまとめて指しても通る" 0 "ci-gate-check OK" check "$d"

d="$(case_dir task-missing-callee)"
backend_with a-run Taskfile.yml taskfile/a.yml > "$d/backend.yml"
expect "task が呼ぶ task の定義ファイルが paths にないと失敗" 1 "taskfile/b.yml がpush の paths:にありません" check "$d"
expect "task が呼ぶ task の定義ファイルが changed.sh の引数にないと失敗" 1 "taskfile/b.yml がchanged.sh の引数（test）にありません" check "$d"

d="$(case_dir task-missing-root)"
backend_with a-run taskfile/a.yml taskfile/b.yml > "$d/backend.yml"
expect "ルートの Taskfile.yml が paths にないと失敗" 1 "Taskfile.yml がpush の paths:にありません" check "$d"

d="$(case_dir task-alias)"
backend_with b-alias Taskfile.yml taskfile/a.yml > "$d/backend.yml"
expect "別名で呼んでも定義ファイルを要求する" 1 "taskfile/b.yml がpush の paths:にありません" check "$d"

expect "Taskfile がなければ、素通りせず失敗" 1 "がありません。タスクの定義を読めない" check "$base" "$tmp/excluded.tsv" "$tmp/no-such/Taskfile.yml"

printf 'e2e.yml\t必須にしない\nbackend.yml\t呼ばれているのに除外\n' > "$tmp/stale.tsv"
expect "呼ばれている workflow が除外にあると失敗" 1 "backend.yml は ci.yml から呼ばれている" check "$base" "$tmp/stale.tsv"

printf 'e2e.yml\t必須にしない\ngone.yml\t消えた\n' > "$tmp/gone.tsv"
expect "存在しない workflow が除外にあると失敗" 1 "gone.yml は pull_request で動く workflow ではない" check "$base" "$tmp/gone.tsv"

printf 'e2e.yml\t必須にしない\n' > "$tmp/push-only.tsv"
d="$(case_dir push-only)"
printf 'name: Push\non:\n  push:\njobs:\n  p:\n    runs-on: ubuntu-latest\n    steps:\n      - run: "true"\n' > "$d/push.yml"
printf 'e2e.yml\t必須にしない\npush.yml\tpush だけ\n' > "$tmp/push-only.tsv"
expect "pull_request で動かない workflow が除外にあると失敗" 1 "push.yml は pull_request で動く workflow ではない" check "$d" "$tmp/push-only.tsv"

printf 'e2e.yml\n' > "$tmp/no-reason.tsv"
expect "理由のない除外は失敗" 1 "理由のない行" check "$base" "$tmp/no-reason.tsv"

gate() { printf '%s' "$1" | bash "$dir/gate.sh"; }
expect "gate は全部 success なら通る" 0 "2 件" gate '{"a":{"result":"success"},"b":{"result":"success"}}'
expect "gate は skipped を失敗にする" 1 "b: skipped" gate '{"a":{"result":"success"},"b":{"result":"skipped"}}'
expect "gate は failure を失敗にする" 1 "a: failure" gate '{"a":{"result":"failure"}}'
expect "gate は cancelled を失敗にする" 1 "a: cancelled" gate '{"a":{"result":"cancelled"}}'
expect "gate は needs が空なら失敗にする" 1 "needs が空" gate '{}'

[ "$failures" -eq 0 ] || { echo "$failures 件失敗"; exit 1; }
echo "all passed"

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
    steps:
      - name: Detect changed paths
        run: |
          bash tooling/ci-changes/changed.sh \
            'a/**' \
            'mise.toml' \
            'mise.lock' \
            '.github/actions/setup-mise/**' \
            'b.yml'
  test:
    needs: changes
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
check() { python3 "$dir/ci-gate-check.py" "$1" "${2:-$tmp/excluded.tsv}"; }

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

d="$(case_dir no-ready-for-review)"
sed -i 's/, ready_for_review//' "$d/e2e.yml"
expect "Draft を飛ばす workflow に ready_for_review がないと失敗" 1 "e2e.yml の pull_request の types に ready_for_review がありません" check "$d"

d="$(case_dir no-pull-request)"
sed -i '/^  pull_request:/d; s/^on:/on: {push: }/' "$d/ci.yml"
expect "ci.yml が pull_request で動かないと失敗" 1 "ci.yml が pull_request で動きません" check "$d"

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

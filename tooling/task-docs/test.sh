#!/usr/bin/env bash
# test.sh: 小さな Taskfile と文書の木を作り、check.sh の終了コードとメッセージを確かめる。
# Run: bash tooling/task-docs/test.sh (task okf-check が lint-docs-sync で本検査の前に実行する)

set -u

dir="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

# tree <名前> <Taskfile のタスク名>...: 名前ごとに desc を持つタスクと、内部タスク secret を持つ木を作る。
tree() {
  local t="$tmp/$1" name
  shift
  mkdir -p "$t/docs/tooling" "$t/docs/adr"
  {
    printf 'version: "3"\ntasks:\n  secret:\n    internal: true\n    cmds: [echo secret]\n'
    for name in "$@"; do printf '  %s:\n    desc: d\n    cmds: [echo x]\n' "$name"; done
  } >"$t/Taskfile.yml"
}

# expect <名前> <終了コード> <標準エラーの断片。空なら標準エラーも空>
expect() {
  local code err
  err="$(bash "$dir/check.sh" "$tmp/$1" 2>&1 >/dev/null)"
  code=$?
  if [ "$code" != "$2" ] || { [ -n "$3" ] && ! grep -qF -- "$3" <<<"$err"; } || { [ -z "$3" ] && [ -n "$err" ]; }; then
    echo "FAIL: $1 (exit $code, want $2; fragment '$3')"
    sed 's/^/    /' <<<"$err"
    failures=$((failures + 1))
  fi
}

# README と docs のどこかに名前があれば通す。内部タスクは書かなくてよい。
tree ok build ns:x be-rollback-check
echo '`task build` で作る。' >"$tmp/ok/README.md"
printf '```bash\ntask ns:x\n```\n\n- be-rollback-check：確かめる\n' >"$tmp/ok/docs/tooling/dev.md"
expect ok 0 ""

# compose-logs は、Make から Task へ移したとき（2309516a）から、どの文書にも書かれないまま公開されていた。
# ADR に名前があっても、使い方の文書ではないので数えない。
tree undocumented compose-logs
echo '`task compose-logs` を足す。' >"$tmp/undocumented/docs/adr/ADR-001.md"
expect undocumented 1 "task compose-logs が README.md にも docs の文書（docs/adr を除く）にもありません"

# 長い名前の一部は、短い名前の記述と読まない。
tree prefix be-rollback be-rollback-check
echo '`task be-rollback-check`' >"$tmp/prefix/README.md"
expect prefix 1 "task be-rollback が README.md"

# 文書が 1 つもなくても、標準入力を待たずに失敗する。
tree nodocs build
expect nodocs 1 "task build が README.md"

# Taskfile が壊れていれば、task のエラーを出して失敗する。
mkdir -p "$tmp/broken" && echo 'version: [' >"$tmp/broken/Taskfile.yml"
expect broken 1 "Taskfile"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"

#!/usr/bin/env bash
# check.sh: task --list-all の公開タスクの名前が、README.md か docs の文書（docs/adr を除く）に書かれていることを確かめる。
# 公開タスクを足して文書に書かないと、利用者もエージェントもそのタスクを見つけられない（docs/tooling/taskfile.md の「文書の同期」）。
# 名前が書かれていることだけを見て、説明が挙動と合っているかは見ない。
# Run: bash tooling/task-docs/check.sh [ルート。省略するとカレント] (task okf-check が lint-docs-sync から実行する)

set -euo pipefail
export LC_ALL=C

root="${1:-.}"
err="$(mktemp)"
trap 'rm -f "$err"' EXIT
# task は成功しても標準エラーに警告を出すことがあるので、失敗したときだけ出す（tooling/task-calls/task-calls.sh と同じ）。
if ! names="$(task -d "$root" --list-all --json 2>"$err" | jq -r '.tasks[].name')"; then
  cat "$err" >&2
  exit 1
fi
mapfile -t docs < <(
  [ -f "$root/README.md" ] && echo "$root/README.md"
  [ -d "$root/docs" ] && find "$root/docs" -name '*.md' -not -path "$root/docs/adr/*"
)

status=0
for name in $names; do
  # 前後が名前に使う文字なら別のタスクの名前の一部である（be-rollback-check の be-rollback）。
  # /dev/null を足し、文書が 1 つもないときに grep が標準入力を待たないようにする。
  if ! grep -qE "(^|[^A-Za-z0-9_:-])${name}([^A-Za-z0-9_:-]|$)" /dev/null "${docs[@]}"; then
    echo "task $name が README.md にも docs の文書（docs/adr を除く）にもありません。使い方を README.md か docs/tooling/ に書くか、利用者が直接実行しない部品なら internal: true にしてください（docs/tooling/taskfile.md の「文書の同期」）。" >&2
    status=1
  fi
done
exit "$status"

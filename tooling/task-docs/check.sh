#!/usr/bin/env bash
# check.sh: task --list-all の公開タスクが、`task <名前>` の形で README.md か docs の文書（docs/adr を除く）に書かれていることを確かめる。
# 公開タスクを足して文書に書かないと、利用者もエージェントもそのタスクを見つけられない（docs/tooling/taskfile.md の「文書の同期」）。
# 書かれていることだけを見て、説明が挙動と合っているかは見ない。
# Run: bash tooling/task-docs/check.sh [ルート。省略するとカレント] (task okf-check が task-docs-check から実行する)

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

# 文書が 1 つもなければ、grep はファイルの引数なしで、ループの標準入力（タスク名）を読んで残りの名前を食う。
if [ "${#docs[@]}" -eq 0 ]; then
  echo "README.md も docs/ の文書（docs/adr を除く）も見つかりません。ルート $root を確かめてください。" >&2
  exit 1
fi

status=0
while IFS= read -r name; do
  # default は引数のない task が実行するので、名前を書かなくてよい。
  [ "$name" = default ] && continue
  # 名前の記号を正規表現として読まない（gen-* は gen に合う）。
  # ponytail: ワイルドカードのタスクは `task gen-*` と書いたときだけ通り、`task gen-foo` の例では通らない。そうしたタスクを足したら * を名前の文字に読み替える。
  literal="$(sed 's/[][\.*^$+?(){}|]/\\&/g' <<<"$name")"
  # 前後が名前に使う文字なら別の語の一部である（be-rollback-check の be-rollback）。
  if ! grep -qE "(^|[^A-Za-z0-9_:-])task ${literal}([^A-Za-z0-9_:-]|$)" "${docs[@]}"; then
    echo "「task $name」が README.md にも docs の文書（docs/adr を除く）にもありません。使い方を README.md か docs/tooling/ に書くか、利用者が直接実行しない部品なら internal: true にしてください（docs/tooling/taskfile.md の「文書の同期」）。" >&2
    status=1
  fi
done <<<"$names"
exit "$status"

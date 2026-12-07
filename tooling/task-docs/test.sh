#!/usr/bin/env bash
# test.sh: 小さな Taskfile と文書の木を作り、check.sh の終了コードとメッセージを確かめる。
# Run: bash tooling/task-docs/test.sh (task task-docs-check が本検査の前に実行する)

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
# 木の中で実行し、名前のワイルドカードが木のファイルに展開されれば見つける。
expect() {
  local code err
  err="$(cd "$tmp/$1" && bash "$dir/check.sh" "$tmp/$1" 2>&1 >/dev/null)"
  code=$?
  if [ "$code" != "$2" ] || { [ -n "$3" ] && ! grep -qF -- "$3" <<<"$err"; } || { [ -z "$3" ] && [ -n "$err" ]; }; then
    echo "FAIL: $1 (exit $code, want $2; fragment '$3')"
    sed 's/^/    /' <<<"$err"
    failures=$((failures + 1))
  fi
}

# README と docs のどこかに `task <名前>` があれば通す。内部タスクと default は書かなくてよい。
tree ok default build ns:x be-rollback-check
echo '`task build` で作る。' >"$tmp/ok/README.md"
printf '```bash\ntask ns:x\n```\n\n- `task be-rollback-check`：確かめる\n' >"$tmp/ok/docs/tooling/dev.md"
expect ok 0 ""

# compose-logs は、Make から Task へ移したとき（2309516a）から、どの文書にも書かれないまま公開されていた。
# ADR に名前があっても、使い方の文書ではないので数えない。
tree undocumented compose-logs
echo '`task compose-ps` で見る。' >"$tmp/undocumented/README.md"
echo '`task compose-logs` を足す。' >"$tmp/undocumented/docs/adr/ADR-001.md"
expect undocumented 1 "「task compose-logs」が README.md"

# 文書が 1 つもない木は、公開タスクごとの報告ではなく、1 回の失敗にする（grep がタスク名を食わない）。
tree nodocs a b
expect nodocs 1 "README.md も docs/ の文書"

# 長い名前の一部は、短い名前の記述と読まない。
tree prefix be-rollback be-rollback-check
echo '`task be-rollback-check`' >"$tmp/prefix/README.md"
expect prefix 1 "「task be-rollback」が README.md"

# 名前が地の文やパスの語に紛れても、タスクの記述と読まない。
tree prose test
echo 'unit test を足す。frontend/apps/web/test/ に置く。' >"$tmp/prose/README.md"
expect prose 1 "「task test」が README.md"

# ワイルドカードの名前を、木のファイル名へ展開せず、正規表現としても読まない（gen-* は gen に合う）。
tree wildcard 'gen-*'
touch "$tmp/wildcard/gen-x"
echo '`task gen` で作る。' >"$tmp/wildcard/README.md"
expect wildcard 1 "「task gen-*」が README.md"
tree wildcard-ok 'gen-*'
echo '`task gen-*` で作る。' >"$tmp/wildcard-ok/README.md"
expect wildcard-ok 0 ""

# Taskfile が壊れていれば、task のエラーを出して失敗する。
mkdir -p "$tmp/broken" && echo 'version: [' >"$tmp/broken/Taskfile.yml"
expect broken 1 "Taskfile"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"

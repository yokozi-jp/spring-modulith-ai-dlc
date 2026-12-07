#!/usr/bin/env bash
# test.sh: steering-check.mjs を一時のリポジトリで動かし、終了コードと出力の断片を確かめる。
# 実行: bash tooling/steering-check/test.sh（task okf-check の docs-boundary-check が、実際の steering の検査の前に実行する）
set -u

dir="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
out="$tmp/out"
trap 'rm -rf "$tmp"' EXIT
failures=0

# expect <label> <exit code> <output fragment>
expect() {
  local label="$1" want="$2" fragment="$3" code
  node "$dir/steering-check.mjs" "$tmp/repo" >"$out" 2>&1
  code=$?
  if [ "$code" != "$want" ] || ! grep -qF -- "$fragment" "$out"; then
    echo "FAIL: $label (exit $code, want $want; fragment '$fragment')"
    sed 's/^/    /' "$out"
    failures=$((failures + 1))
  fi
}

steering="$tmp/repo/.kiro/steering/area.md"
mkdir -p "$tmp/repo/.kiro/steering" "$tmp/repo/docs/area"
: >"$tmp/repo/docs/area/index.md"
: >"$tmp/repo/docs/area/日本語の文書.md"
good='---
inclusion: fileMatch
fileMatchPattern: ["src/**", "docs/area/**"]
name: area
description: docs/area/ を変えるときに使う。
---

`docs/area/index.md`を読む。
[ADR](../../docs/area/index.md)と、`docs/area/日本語の文書.md`、docs/area/index.md、docs/area/、docs/area/index.md を読む。'
printf '%s\n' "$good" >"$steering"
expect "実在する docs/ のパス、glob、日本語のパス、文末の句点、空白で区切ったパスは通す" 0 "steering-check OK"

printf '%s\n%s\n' "$good" '`docs/日本語の存在しない文書.md`を読む。' >"$steering"
expect "非 ASCII の文字を含む存在しない docs/ のパスは失敗にする" 1 ".kiro/steering/area.md: docs/日本語の存在しない文書.md"

printf '%s\n%s\n' "$good" '`docs/area/no-such.md`、docs/area/no-such-dir/ を読む。' >"$steering"
expect "存在しない ASCII の docs/ のパスは失敗にする" 1 ".kiro/steering/area.md: docs/area/no-such-dir/"

printf '%s\n%s\n' "$good" 'docs/area/index.mdを読む。' >"$steering"
expect "直後に日本語を続けたパスは、バッククォートか空白で区切るよう促して失敗にする" 1 "パスをバッククォートで囲むか、パスの後に空白を置いてください"

printf '%s\n%s\n' "$good" '#[[file:docs/area/index.md]]' >"$steering"
expect "#[[file:docs/...]] で docs を展開すると失敗にする" 1 ".kiro/steering/area.md:10: #[[file:docs/area/index.md]]"

printf '%s\n' "$good" | sed 's/inclusion: fileMatch/inclusion: sometimes/' >"$steering"
expect "inclusion が許す値でなければ失敗にする" 1 "inclusion が不正です: sometimes"

printf '%s\n' "$good" | sed '/^name:/d' >"$steering"
expect "fileMatch に name がなければ失敗にする" 1 "fileMatch には文字列の name が必要です"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"

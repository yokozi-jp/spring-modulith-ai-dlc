#!/usr/bin/env bash
# test.sh: check.sh を本文の例で検査する。実行: task pr-review-line-test
set -u

dir="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

# expect <label> <exit code> <本文>
expect() {
  local label="$1" want="$2" code
  printf '%s\n' "$3" >"$tmp/body.md"
  "$dir/check.sh" "$tmp/body.md" >"$tmp/out" 2>&1
  code=$?
  if [ "$code" != "$want" ]; then
    echo "FAIL: $label (exit $code, want $want)"
    sed 's/^/    /' "$tmp/out"
    failures=$((failures + 1))
  fi
}

expect "SHA と指摘を書いた行は通す" 0 '- **Review:** /thermos 37429bc0: P1 の 3 件を直した'
expect "バッククォートで囲んだ SHA も通す" 0 '- **Review:** /thermos `37429bc0` の指摘を直した'
expect "実行しない理由を書いた行は通す" 0 '- **Review:** skip: docs の誤字だけ'
# PR #842 で実際にあった誤り：/thermos を後に回して Pull Request を作った。
expect "後に回した行は止める" 1 '- **Review:** /thermos は Ready for review の前に実行する。'
expect "テンプレートのままの行は止める" 1 '- **Review:** <!-- /thermos の指摘と対応。実行しなかったときは理由（例：docs の誤字だけ）を書く -->'
expect "理由のない skip は止める" 1 '- **Review:** skip:'
expect "Review の行が無い本文は止める" 1 '## Evidence'

[ "$failures" -eq 0 ] && echo "all passed" || exit 1

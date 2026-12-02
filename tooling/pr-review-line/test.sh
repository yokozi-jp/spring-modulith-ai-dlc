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
  LC_ALL=C.UTF-8 "$dir/check.sh" "$tmp/body.md" >"$tmp/out" 2>&1
  code=$?
  if [ "$code" != "$want" ]; then
    echo "FAIL: $label (exit $code, want $want)"
    sed 's/^/    /' "$tmp/out"
    failures=$((failures + 1))
  fi
}

expect "SHA と指摘を書いた行は通す" 0 '- **Review:** /thermos 37429bc0: P1 の 3 件を直した'
expect "SHA の直後の日本語も通す" 0 '- **Review:** /thermos 37429bc0の指摘を直した'
expect "バッククォートで囲んだ大文字の SHA も通す" 0 '- **Review:** /thermos `37429BC0` の指摘を直した'
expect "CRLF の本文も通す" 0 $'## Evidence\r\n- **Review:** /thermos 37429bc0: 直した\r'
expect "行の前後のコメントは読まない" 0 '- **Review:** <!-- a --> /thermos 37429bc0 <!-- b -->'
expect "実行しない理由を書いた行は通す" 0 '- **Review:** Skip: docs の誤字だけ'
# PR #842 で実際にあった誤り：/thermos を後に回して Pull Request を作った。
expect "後に回した行は止める" 1 '- **Review:** /thermos は Ready for review の前に実行する。'
expect "後で実行すると書いた行は SHA があっても止める" 1 '- **Review:** TODO: /thermos 1234567 を後で'
expect "理由のない skip は止める" 1 $'- **Review:** skip:\r'
expect "Review の行が無い本文は止める" 1 '## Evidence'
expect "複数行のコメントの中の行は読まない" 1 $'<!--\n- **Review:** /thermos 37429bc0\n-->\n- **Review:**'
expect "コードブロックの中の行は読まない" 1 $'```text\n- **Review:** /thermos 37429bc0\n```\n- **Review:**'
template="$(cd "$dir/../.." && cat .github/PULL_REQUEST_TEMPLATE.md)"
expect "テンプレートのままの本文は止める" 1 "$template"

[ "$failures" -eq 0 ] && echo "all passed" || exit 1

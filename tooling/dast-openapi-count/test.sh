#!/usr/bin/env bash
# test.sh: dast-openapi-count が、operation の数の誤り、読む対象のない契約、取り込んだ数を比べない plan で失敗することを確かめる。
# Run: bash tooling/dast-openapi-count/test.sh (task dast-openapi-count が本検査の前に実行する)

set -u

root="$(cd "$(dirname "$0")/../.." && pwd)"
check="$root/tooling/dast-openapi-count/check.py"
tmp="$(mktemp -d)"
out="$(mktemp)"
trap 'rm -rf "$tmp" "$out"' EXIT
failures=0

contract="$root/openapi/openapi.yaml"
passive="$root/docker/zap/passive.yaml"
active="$root/docker/zap/active.yaml"

# match=xF にすると、出力のいずれかの行が needle と完全に一致することを求める（13 が 3 に一致しないように）。
# expect <名前> <終了コード> <出力に含まれる文字列> <引数...>
expect() {
  local name="$1" code="$2" needle="$3"
  shift 3
  python3 "$check" "$@" > "$out" 2>&1
  local actual=$?
  if [ "$actual" -ne "$code" ] || ! grep -q"${match:-F}" -- "$needle" "$out"; then
    echo "FAIL: $name (終了コード $actual、期待 $code、期待する出力: $needle)"
    sed 's/^/  | /' "$out"
    failures=$((failures + 1))
  else
    echo "ok: $name"
  fi
}

# 契約の operation の数
printf 'paths:\n  /a:\n    get: {}\n    put: {}\n  /b/{id}:\n    parameters: []\n    summary: x\n    delete: {}\n' > "$tmp/three.yaml"
printf 'paths:\n  /a:\n    parameters: []\n' > "$tmp/none.yaml"
printf 'openapi: 3.1.0\n' > "$tmp/no-paths.yaml"
match=xF expect "path ごとの get、put、delete を operation として数える（parameters と summary は数えない）" 0 "3" count "$tmp/three.yaml"
grep -c '^    \(get\|put\|post\|delete\|patch\|head\|options\):' "$contract" > "$tmp/expected"
match=xF expect "今の契約の operation の数は契約の HTTP メソッドの行の数と一致する" 0 "$(cat "$tmp/expected")" count "$contract"
expect "operation が 1 つも無い契約は失敗する" 1 "operation が 1 つもありません" count "$tmp/none.yaml"
expect "paths の無い契約は失敗する" 1 "paths が読めません" count "$tmp/no-paths.yaml"

# plan の openapi job の test
expect "今の plan は通る" 0 "plan 2 件" plans "$passive" "$active"
expect "引数なしでも今の plan を読む" 0 "plan 2 件" plans

plan_with() {
  sed "$1" "$passive" > "$tmp/$2.yaml"
}
plan_with 's/operator: "=="/operator: ">"/' gt
expect "operator が == でない plan は失敗する" 1 "operator: \"==\"" plans "$tmp/gt.yaml"
plan_with 's/value: OPENAPI_OPERATIONS/value: 7/' fixed
expect "数を手で書いた plan は失敗する" 1 "OPENAPI_OPERATIONS" plans "$tmp/fixed.yaml"
plan_with 's/onFail: error/onFail: warn/' warn
expect "onFail が error でない plan は失敗する" 1 "onFail: error" plans "$tmp/warn.yaml"
plan_with 's/type: stats$/type: alert/' wrong-type
expect "type が stats でない test は失敗する" 1 "type: stats" plans "$tmp/wrong-type.yaml"
plan_with 's/statistic: openapi.urls.added/statistic: openapi.urls.found/' other-stat
expect "取り込んだ数の test が無い plan は失敗する" 1 "test が 0 個" plans "$tmp/other-stat.yaml"
plan_with 's/type: openapi$/type: spider/' no-job
expect "openapi job の無い plan は失敗する" 1 "openapi の job が 0 個" plans "$tmp/no-job.yaml"
expect "存在しない plan は失敗する" 1 "読めません" plans "$tmp/missing.yaml"

[ "$failures" -eq 0 ] || { echo "$failures 件失敗"; exit 1; }

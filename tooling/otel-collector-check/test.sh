#!/usr/bin/env bash
# test.sh: task otel-collector-check が、2 つの設定ファイルの分割が崩れたときに失敗することを確かめる（#182）。
# 検査が通るだけでは、受け口を確かめる前に通っていないかが分からない。壊した設定を一時のコピーへ置き、検査が理由つきで落ちることを見る。
# 一時のコピーで流すので、作業ツリーの設定は変えない。docker と task が要るので、CI の otel-collector.yml が実行する。
# Run: bash tooling/otel-collector-check/test.sh

set -u

root="$(cd "$(dirname "$0")/../.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

work="$tmp/work"
mkdir -p "$work/frontend/apps/web/src"
cp -r "$root/docker" "$root/Taskfile.yml" "$root/taskfile" "$root/.env.example" "$work/"
cp "$root/frontend/apps/web/src/routeTree.gen.ts" "$work/frontend/apps/web/src/"
cd "$work" || exit 1

# check <名前> <pass|fail> <出力に含まれる文字列。無ければ空>
check() {
  local name="$1" want="$2" needle="$3" out status=0
  out="$(task otel-collector-check 2>&1)" || status=$?
  if { [ "$want" = pass ] && [ "$status" -eq 0 ]; } ||
    { [ "$want" = fail ] && [ "$status" -ne 0 ] && [[ "$out" == *"$needle"* ]]; }; then
    echo "ok: $name"
  else
    echo "FAIL: $name (期待 $want「$needle」、終了コード $status)"
    printf '%s\n' "$out" | tail -n 20 | sed 's/^/    /'
    failures=$((failures + 1))
  fi
}

# mutate <ファイル> <python の式。s に本文が入る>。元のファイルは .orig に取り、restore で戻す。
mutate() {
  cp "docker/otel-collector/$1" "docker/otel-collector/$1.orig"
  python3 - "docker/otel-collector/$1" "$2" <<'PY'
import sys
path, expr = sys.argv[1], sys.argv[2]
s = open(path, encoding="utf-8").read()
t = eval(expr)
assert t != s, "変異が効いていません: " + expr
open(path, "w", encoding="utf-8").write(t)
PY
}
restore() {
  mv "docker/otel-collector/$1.orig" "docker/otel-collector/$1"
}

check "分割した設定は通る" pass ""

mutate config.yaml 's.replace("limit_percentage: 80", "limit_percentage: 70", 1)'
check "memory_limiter が 2 ファイルでずれると失敗する" fail "memory_limiter の定義が"
restore config.yaml

mutate frontend.yaml 's.replace("processors: [memory_limiter, transform/frontend_validate,", "processors: [memory_limiter, transform/log_attributes, transform/frontend_validate,", 1)'
check "frontend.yaml が config.yaml の processor に頼ると失敗する" fail "単独で検証を通りません"
restore frontend.yaml

mutate config.yaml 's.replace("receivers:\n  otlp:", "receivers:\n  faro:\n    endpoint: ${env:OTEL_COLLECTOR_FARO_HTTP_ENDPOINT:-localhost:12347}\n  otlp:", 1).replace("      receivers: [otlp]", "      receivers: [otlp, faro]", 1)'
check "config.yaml がブラウザの受け口を開くと失敗する" fail "ブラウザの受け口（12347）を開いています"
restore config.yaml

mutate frontend.yaml 's.replace("receivers:\n", "receivers:\n  otlp:\n    protocols:\n      http:\n        endpoint: ${env:OTEL_COLLECTOR_OTLP_HTTP_ENDPOINT:-localhost:4318}\n", 1).replace("      receivers: [faro]", "      receivers: [faro, otlp]", 1)'
check "frontend.yaml が OTLP の受け口を開くと失敗する" fail "バックエンドの OTLP を受けています"
restore frontend.yaml

[ "$failures" -eq 0 ] || { echo "$failures 件失敗"; exit 1; }

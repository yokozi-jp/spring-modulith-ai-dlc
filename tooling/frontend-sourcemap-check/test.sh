#!/usr/bin/env bash
# Run: bash tooling/frontend-sourcemap-check/test.sh (task fe-sourcemap-check runs it before the real check)

set -u

dir="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
out="$work/out"
trap 'rm -r "$work"' EXIT
failures=0

# fixtures/ok（bundle が配信物の代わり）を写し、mutate が壊した状態で check.mjs の終了コードと出力を確かめる。
expect() {
  local name="$1" want="$2" fragment="$3" mutate="$4" code
  mkdir "$work/$name"
  cp -R "$dir/fixtures/ok/." "$work/$name/"
  (cd "$work/$name" && eval "$mutate")
  node "$dir/check.mjs" "$work/$name/bundle" "$work/$name/maps" boom >"$out" 2>&1
  code=$?
  if [ "$code" != "$want" ] || ! grep -qF -- "$fragment" "$out"; then
    echo "FAIL: $name (exit $code, want $want; fragment '$fragment')"
    sed 's/^/    /' "$out"
    failures=$((failures + 1))
  fi
}

# 位置は fixtures/ok/maps の mappings が決める。JS の 2 行 18 列（"boom" の b、1 始まり）が、元の 2 行 18 列へ戻る。列ごとに別の位置へ戻す mapping にしてあるので、列か行の換算が 1 ずれると出力が変わる。列と行の換算を誤ると、この出力が変わる。
expect ok 0 "app.js:2:18 -> ../../src/a.ts:2:18" true
expect map-back-in-dist 1 "配信物に source map があります" 'cp maps/assets/app.js.map bundle/assets/'
expect comment-in-js 1 "配信物に sourceMappingURL があります" 'echo "//# sourceMappingURL=app.js.map" >> bundle/assets/app.js'
expect no-map 1 "に対応する source map がありません" 'rm maps/assets/app.js.map'
expect wrong-source 1 "元のソースへ戻りません" "sed -i 's/boom/other/' maps/assets/app.js.map"
expect missing-marker 1 "がありません。ソースの文字列を変えたなら" "sed -i 's/boom/other/' bundle/assets/app.js"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"

#!/usr/bin/env bash
# Run: bash tooling/frontend-sourcemap-check/test.sh (task fe-sourcemap-check runs it before the real check)

set -u

dir="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
out="$work/out"
trap 'rm -r "$work"' EXIT
failures=0

# fixtures/ok を写し、mutate が壊した状態で check.mjs の終了コードと出力を確かめる。
expect() {
  local name="$1" want="$2" fragment="$3" mutate="$4" code
  mkdir "$work/$name"
  cp -R "$dir/fixtures/ok/." "$work/$name/"
  (cd "$work/$name" && eval "$mutate")
  node "$dir/check.mjs" "$work/$name/dist" "$work/$name/maps" boom >"$out" 2>&1
  code=$?
  if [ "$code" != "$want" ] || ! grep -qF -- "$fragment" "$out"; then
    echo "FAIL: $name (exit $code, want $want; fragment '$fragment')"
    sed 's/^/    /' "$out"
    failures=$((failures + 1))
  fi
}

expect ok 0 "frontend-sourcemap-check OK" true
expect map-back-in-dist 1 "配信物に source map があります" 'cp maps/assets/app.js.map dist/assets/'
expect comment-in-js 1 "配信物に sourceMappingURL があります" 'echo "//# sourceMappingURL=app.js.map" >> dist/assets/app.js'
expect no-map 1 "に対応する source map がありません" 'rm maps/assets/app.js.map'
expect wrong-source 1 "元のソースへ戻りません" "sed -i 's/boom/other/' maps/assets/app.js.map"
expect missing-marker 1 "がありません。ソースの文字列を変えたなら" "sed -i 's/boom/other/' dist/assets/app.js"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"

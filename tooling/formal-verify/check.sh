#!/usr/bin/env bash
# Model-check a verification skill's TLA+ model with TLC (docs/agents/formal-verification.md).
# Run: tooling/formal-verify/check.sh <skill-dir> [cfg...]
# Checks <skill-dir>/model/<cfg>.cfg for each cfg named, or every model/*.cfg. The spec is the one .tla in model/.
# A cfg's first line is "\* expect: pass" or "\* expect: <invariant TLC must report>".
# For a temporal violation, which TLC does not name, the expected name is the cfg's one PROPERTY.
# A cfg that expects pass must list its checks under exactly one INVARIANT, INVARIANTS, PROPERTY or PROPERTIES keyword:
# TLC passes a cfg that checks nothing, and mutants.py replaces that one block.
# Exit 0 when every cfg gives its expected result. A run's TLC output is kept only when it does not.
set -euo pipefail

tla_version="v1.7.4"
tla_sha256="936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88"

if [ $# -lt 1 ]; then
  echo "usage: $0 <skill-dir> [cfg...]" >&2
  exit 2
fi
model="$1/model"
shift
shopt -s nullglob
specs=("$model"/*.tla)
if [ ${#specs[@]} -ne 1 ]; then
  echo "FAIL $model must hold exactly one .tla, found ${#specs[@]}" >&2
  exit 2
fi
spec="${specs[0]}"

# TLC's work files stay out of /tmp, which is a small tmpfs on some machines.
cache="${XDG_CACHE_HOME:-$HOME/.cache}/formal-verify-tla"
jar="$cache/tla2tools-$tla_version.jar"
mkdir -p "$cache/runs"
if ! { [ -f "$jar" ] && echo "$tla_sha256  $jar" | sha256sum -c --status; }; then
  curl -fsSL -o "$jar" "https://github.com/tlaplus/tlaplus/releases/download/$tla_version/tla2tools.jar"
  echo "$tla_sha256  $jar" | sha256sum -c --status
fi
# Java は JAVA_HOME か、なければ PATH の java（通常は mise.lock の版を選ぶ shims、ADR-090）を使う。
if ! java="$(command -v "${JAVA_HOME:+$JAVA_HOME/bin/}java")"; then
  echo "FAIL java が見つかりません。mise install --locked を実行してください（docs/local-env-setup/setup.md）。" >&2
  exit 2
fi

configs=("$@")
if [ ${#configs[@]} -eq 0 ]; then
  for f in "$model"/*.cfg; do configs+=("$(basename "$f" .cfg)"); done
fi

# checked <cfg> <keyword regex>: the names the cfg lists after the keywords that match, up to the next keyword.
checked() {
  sed 's/\\\*.*//' "$1" | awk -v want="$2" '
    $1 ~ /^(CONSTANTS?|INIT|NEXT|SPECIFICATION|INVARIANTS?|PROPERT(Y|IES)|CONSTRAINTS?|ACTION_CONSTRAINTS?|SYMMETRY|VIEW|ALIAS|POSTCONDITION|CHECK_DEADLOCK)$/ { kw = $1; $1 = "" }
    kw ~ want { for (i = 1; i <= NF; i++) if ($i != "") print $i }'
}

status=0
for cfg in "${configs[@]}"; do
  file="$model/$cfg.cfg"
  expected="$( [ -f "$file" ] && sed -n '1s/^\\\* expect: //p' "$file" || true)"
  if [ -z "$expected" ]; then
    echo "FAIL $cfg: $file is missing or its first line is not '\\* expect: <pass or invariant>'"
    status=1
    continue
  fi
  # With nothing to check, TLC passes any model, so a pass would prove nothing.
  if [ "$expected" = pass ] && [ -z "$(checked "$file" '^(INVARIANTS?|PROPERT(Y|IES))$')" ]; then
    echo "FAIL $cfg: $file expects pass but lists no INVARIANT or PROPERTY, so TLC would pass without checking anything. List the invariants or properties it checks"
    status=1
    continue
  fi
  blocks="$(sed 's/\\\*.*//' "$file" | awk '$1 ~ /^(INVARIANTS?|PROPERT(Y|IES))$/' | wc -l)"
  if [ "$expected" = pass ] && [ "$blocks" -ne 1 ]; then
    echo "FAIL $cfg: $file expects pass but lists its checks under $blocks INVARIANT or PROPERTY keywords. List them under one, the block that mutants.py replaces"
    status=1
    continue
  fi
  out="$(mktemp -d "$cache/runs/$cfg.XXXXXX")"
  set +e
  "$java" -XX:+UseParallelGC -cp "$jar" tlc2.TLC -workers auto \
    -metadir "$out" -config "$file" "$spec" >"$out/tlc.out" 2>&1
  set -e
  violated="$(grep -oP '^Error: Invariant \K\S+(?= is violated)' "$out/tlc.out" || true)"
  if grep -q '^Model checking completed. No error has been found.' "$out/tlc.out"; then
    got=pass
  elif [ -n "$violated" ]; then
    got="$violated"
  elif grep -q '^Error: Temporal properties were violated' "$out/tlc.out"; then
    # TLC does not name the property, so the name is known only when the cfg lists one.
    mapfile -t properties < <(checked "$file" '^PROPERT(Y|IES)$')
    if [ ${#properties[@]} -eq 1 ]; then got="${properties[0]}"; else got=temporal; fi
  elif grep -q '^Error: Deadlock reached' "$out/tlc.out"; then
    got=deadlock
  else
    got=error
  fi
  states="$(grep -oP '\d+(?= distinct states found)' "$out/tlc.out" | tail -1 || true)"
  if [ "$got" = "$expected" ]; then
    echo "OK   $cfg: $got (expected), ${states:-?} distinct states"
    rm -rf "$out"
  else
    echo "FAIL $cfg: got $got, expected $expected. TLC output: $out/tlc.out"
    grep -m 5 -iE 'error|is false' "$out/tlc.out" | sed 's/^/     /' || true
    status=1
  fi
done
exit $status

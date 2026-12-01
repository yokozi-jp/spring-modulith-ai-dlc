#!/usr/bin/env bash
# frontend-check.test.sh: feeds Stop, SubagentStop, and PostFileSave JSON to the hook in a temporary repository with a stub vp,
# and checks what the hook runs and what it prints.
# Run: bash .kiro/hooks/frontend-check.test.sh

set -u

here="$(cd "$(dirname "$0")" && pwd)"
. "$here/../../tooling/scratch-git/scratch-git.sh" || exit 1
tmp="$(cd "$(mktemp -d)" && pwd -P)"
trap 'rm -rf "$tmp"' EXIT
repo="$tmp/repo"
stub="$tmp/stub"
log="$tmp/vp.log"
failures=0

mkdir -p "$stub"
cat >"$stub/vp" <<'EOF'
#!/usr/bin/env bash
printf '%s|%s\n' "$PWD" "$*" >>"$VP_LOG"
case "$1" in
  lint) [ -z "${VP_LINT_FAIL:-}" ] || { printf '%s\n' "$VP_LINT_FAIL"; exit 1; } ;;
  test) [ -z "${VP_TEST_FAIL:-}" ] || { printf ' ✓ lint/feature-layout.test.js (18 tests)\n\n Failed Tests 1\n FAIL lint/lint-config.test.js > rule\n%s\n' "$VP_TEST_FAIL"; exit 1; } ;;
esac
EOF
chmod +x "$stub/vp"

# seed <repository>: a repository with the files the cases change.
seed() {
  mkdir -p "$1/.kiro/hooks" "$1/frontend/node_modules" "$1/frontend/apps/web/src/features/order/pages" "$1/frontend/apps/web/src/lib" "$1/frontend/lint" "$1/docs"
  cp "$here/frontend-check.sh" "$1/.kiro/hooks/"
  printf 'node_modules/\n' >"$1/.gitignore"
  for file in frontend/apps/web/src/features/order/pages/order-page.tsx frontend/apps/web/src/lib/format.ts frontend/lint/rule.js frontend/vite.config.ts frontend/apps/web/src/style.css docs/x.md; do
    printf 'export {};\n' >"$1/$file"
  done
  git -C "$1" init -q && git -C "$1" add -A && git -C "$1" commit -qm init
}
seed "$repo"

reset() {
  git -C "$repo" reset -q --hard && git -C "$repo" clean -qfd
  rm -rf "$tmp/state"
  unset VP_LINT_FAIL VP_TEST_FAIL
}

# run <stdin> [PATH]: runs the hook from the repository root, as Kiro does, and sets $out.
run() {
  : >"$log"
  out="$(cd "$repo" && printf '%s' "$1" | PATH="${2:-$stub:$PATH}" VP_LOG="$log" XDG_STATE_HOME="$tmp/state" KIRO_SESSION_ID="${session:-s1}" bash .kiro/hooks/frontend-check.sh 2>/dev/null)"
  code=$?
  # Kiro reads exit 1 from a Stop hook as "keep working", so every path must exit 0.
  [ "$code" = 0 ] || fail "exit $code (want 0) with stdin: $1"
}

fail() {
  echo "FAIL: $1"
  failures=$((failures + 1))
}

# expect_log <label> <grep -E pattern>, refute_log <label> <pattern>, expect_silent <label>, expect_block <label> <fixed text>
expect_log() { grep -qE -- "$2" "$log" || fail "$1 (vp calls lack /$2/: $(cat "$log"))"; }
refute_log() { ! grep -qE -- "$2" "$log" || fail "$1 (vp calls match /$2/: $(cat "$log"))"; }
expect_silent() { [ -z "$out" ] || fail "$1 (stdout is not empty: $out)"; }
expect_block() {
  if [ "$(printf '%s' "$out" | jq -r .decision 2>/dev/null)" != block ]; then
    fail "$1 (stdout is not a block decision: $out)"
  elif ! printf '%s' "$out" | jq -r .reason | grep -qF -- "$2"; then
    fail "$1 (reason lacks \"$2\": $(printf '%s' "$out" | jq -r .reason))"
  fi
}

stop='{"session_id":"s1","hook_event_name":"Stop","cwd":"'"$repo"'"}'
saved() { printf '{"session_id":"s1","hook_event_name":"PostFileSave","cwd":"%s","file_path":"%s"}' "$repo" "$1"; }
lint_of() { printf '^%s/frontend\\|lint --no-error-on-unmatched-pattern -f agent %s$' "$1" "$2"; }

reset
run "$stop"
expect_silent "clean tree"
[ -s "$log" ] && fail "clean tree (vp ran: $(cat "$log"))"

reset
printf 'export const a = 1;\n' >>"$repo/frontend/apps/web/src/features/order/pages/order-page.tsx"
run "$stop"
expect_silent "modified file that passes"
expect_log "modified file is linted from frontend/" "$(lint_of "$repo" apps/web/src/features/order/pages/order-page.tsx)"
refute_log "modified feature file keeps the layout" '\|test '
refute_log "no --fix" '--fix'

reset
printf 'x\n' >>"$repo/frontend/apps/web/src/lib/format.ts"
git -C "$repo" add frontend/apps/web/src/lib/format.ts
VP_LINT_FAIL='apps/web/src/lib/format.ts:1:1: error eslint(no-var): Unexpected var' run "$stop"
expect_block "staged file that fails lint" "apps/web/src/lib/format.ts:1:1: error eslint(no-var)"
expect_block "reason names the command" "vp lint -f agent apps/web/src/lib/format.ts"

reset
printf 'x\n' >"$repo/frontend/apps/web/src/lib/new.ts"
printf 'x\n' >"$repo/frontend/apps/web/src/new.css"
printf 'x\n' >"$repo/docs/y.ts"
run "$stop"
expect_log "untracked file is linted" "$(lint_of "$repo" apps/web/src/lib/new.ts)"

reset
rm "$repo/frontend/apps/web/src/lib/format.ts" "$repo/frontend/apps/web/src/style.css"
run "$stop"
refute_log "deleted file is not linted" '\|lint '

reset
printf 'x\n' >"$repo/frontend/apps/web/src/features/order/pages/new-page.tsx"
run "$stop"
expect_log "added feature file runs feature-layout" "^$repo/frontend\\|test run --dir lint --exclude \\*\\*/fixtures/\\*\\* feature-layout$"

reset
rm "$repo/frontend/apps/web/src/features/order/pages/order-page.tsx"
run "$stop"
expect_log "deleted feature file runs feature-layout" '\|test run .* feature-layout$'

reset
printf 'x\n' >>"$repo/frontend/lint/rule.js"
run "$stop"
expect_log "lint rule change runs lint-config" '\|test run --dir lint --exclude \*\*/fixtures/\*\* lint-config feature-layout$'
expect_log "lint rule is linted" "$(lint_of "$repo" lint/rule.js)"

reset
printf 'x\n' >>"$repo/frontend/vite.config.ts"
VP_TEST_FAIL='AssertionError: expected [] to strictly equal [ "react-rules(no-effect)" ]' run "$stop"
expect_log "vite.config.ts change runs lint-config" '\|test run .* lint-config feature-layout$'
expect_block "failed test is reported" 'AssertionError: expected [] to strictly equal'
printf '%s' "$out" | jq -r .reason | grep -qF '✓' && fail "passing tests are left out of the reason"

reset
long="$(for i in $(seq 1 200); do printf 'apps/web/src/lib/format.ts:%s:1: error %0200d\n' "$i" 0; done)"
printf 'x\n' >>"$repo/frontend/apps/web/src/lib/format.ts"
VP_LINT_FAIL="$long" run "$stop"
expect_block "long output is reported" "truncated"
[ "$(printf '%s' "$out" | jq -r .reason | wc -c)" -le 3000 ] || fail "long output is capped below the 3000 characters Kiro keeps inline"

reset
git -C "$repo" worktree add -q -b wt "$tmp/wt"
git -C "$repo" worktree add -q -b wt2 "$tmp/wt2"
mkdir -p "$tmp/wt/frontend/node_modules" "$tmp/wt2/frontend/node_modules"
printf 'x\n' >"$tmp/wt/frontend/apps/web/src/lib/b.ts"
printf 'x\n' >"$tmp/wt2/frontend/apps/web/src/lib/c.ts"
run "$(saved "$tmp/wt/frontend/apps/web/src/lib/b.ts")"
expect_silent "PostFileSave prints nothing"
refute_log "PostFileSave runs no check" '.'
run "$stop"
expect_log "recorded worktree is checked" "$(lint_of "$tmp/wt" apps/web/src/lib/b.ts)"
refute_log "unrecorded worktree is not checked" "^$tmp/wt2/"
session=s2 run "$stop"
refute_log "another session's record is not used" "^$tmp/wt/"
VP_LINT_FAIL='apps/web/src/lib/b.ts:1:1: error eslint(no-var)' run '{"session_id":"s1","hook_event_name":"SubagentStop","cwd":"'"$repo"'","agent_id":"a1","agent_name":"poteto-agent","last_assistant_message":"done"}'
expect_block "SubagentStop checks the recorded worktree" "In $tmp/wt/frontend:"

reset
run "$(saved frontend/apps/web/src/lib/format.ts)"
grep -qxF "$repo" "$tmp/state/kiro-hooks/frontend-check/s1" 2>/dev/null || fail "relative file_path is resolved against the hook's directory"

reset
seed "$tmp/other"
printf 'x\n' >"$tmp/other/frontend/apps/web/src/lib/d.ts"
run "$(saved "$tmp/other/frontend/apps/web/src/lib/d.ts")"
run "$stop"
refute_log "another repository is not checked" "^$tmp/other/"

reset
printf 'x\n' >>"$repo/frontend/apps/web/src/lib/format.ts"
mv "$repo/frontend/node_modules" "$tmp/node_modules"
run "$stop"
refute_log "checkout without node_modules is skipped" '.'
mv "$tmp/node_modules" "$repo/frontend/node_modules"

for missing in vp jq; do
  dir="$tmp/no-$missing"
  mkdir -p "$dir"
  for tool in bash cat jq git dirname tr grep awk mkdir find head tail rm; do
    [ "$tool" = "$missing" ] || ln -sf "$(command -v "$tool")" "$dir/$tool"
  done
  [ "$missing" = vp ] || ln -sf "$stub/vp" "$dir/vp"
  run "$stop" "$dir"
  expect_silent "missing $missing"
  refute_log "missing $missing runs no check" '.'
done

for input in '' '{not json' '{"hook_event_name":"PreToolUse","tool_name":"fs_write","tool_input":{"path":"frontend/a.ts"}}'; do
  run "$input"
  expect_silent "stdin: $input"
  refute_log "stdin runs no check: $input" '.'
done
reset

definition="$here/frontend-check.json"
matcher="$(jq -r '.hooks[] | select(.trigger == "PostFileSave") | .matcher' "$definition")"
for path in frontend/apps/web/src/a.ts /abs/worktree/frontend/lint/rule.js; do
  [ "$(jq -n --arg path "$path" --arg matcher "$matcher" '$path | test($matcher)')" = true ] || fail "the PostFileSave matcher does not match $path"
done
[ "$(jq -n --arg matcher "$matcher" '"backend/src/main/java/A.java" | test($matcher)')" = false ] || fail "the PostFileSave matcher matches a backend path"
jq -e '.version == "v1" and ([.hooks[] | select((.trigger == "Stop" or .trigger == "SubagentStop") and .action.type == "command" and .action.command == "bash .kiro/hooks/frontend-check.sh" and .matcher == null)] | length) == 2' "$definition" >/dev/null ||
  fail "frontend-check.json lacks the Stop and SubagentStop hooks that run frontend-check.sh for every agent"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"

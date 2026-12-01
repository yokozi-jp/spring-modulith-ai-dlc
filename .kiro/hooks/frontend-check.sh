#!/usr/bin/env bash
# frontend-check.sh: Stop hook that lints the frontend files an agent changed, and runs the lint
# config tests when the lint config or the feature layout changed.
#
# PostFileSave records the git root of each written frontend file per session, so that a session
# in the main worktree also checks the worktree it writes to.
#
# Contract (Kiro 3.8 Stop and SubagentStop): exit 0 with {"decision":"block","reason":...} on stdout
# keeps the agent working with the reason, and exit 0 with empty stdout lets it stop. Kiro runs
# these hooks once per prompt, so a failure is reported once and the next stop goes through.
# The script exits 0 on every path, because Kiro reads exit 1 from these hooks as "keep working".
#
# Fail-open: no stdin, invalid JSON, missing jq, git, or vp, a root without frontend/node_modules,
# or the timeout in frontend-check.json lets the agent stop.
#
# ponytail: a worktree that the session changed only through the shell is checked only after a
# write tool touched it. The reason keeps the first 40 lines of each command and about 2800
# characters in total; rerun the printed command for the full output.

payload="$(cat 2>/dev/null || true)"
[ -n "$payload" ] || exit 0
command -v jq >/dev/null 2>&1 || exit 0
command -v git >/dev/null 2>&1 || exit 0
event="$(printf '%s' "$payload" | jq -r '.hook_event_name // empty' 2>/dev/null)" || exit 0

root="$(cd "$(dirname "$0")/../.." && pwd -P)"
# Kiro sets KIRO_SESSION_ID to the session's root conversation for every hook it runs.
key="${KIRO_SESSION_ID:-$(printf '%s' "$payload" | jq -r '.session_id // empty' 2>/dev/null)}"
key="$(printf '%s' "$key" | tr -cd 'A-Za-z0-9._-')"
state="${XDG_STATE_HOME:-$HOME/.local/state}/kiro-hooks/frontend-check"

record() {
  local file top
  [ -n "$key" ] || return 0
  file="$(printf '%s' "$payload" | jq -r '.file_path // empty' 2>/dev/null)"
  [ -n "$file" ] || return 0
  case "$file" in /*) ;; *) file="$PWD/$file" ;; esac
  top="$(git -C "$(dirname "$file")" rev-parse --show-toplevel 2>/dev/null)" || return 0
  mkdir -p "$state" 2>/dev/null || return 0
  grep -qxF "$top" "$state/$key" 2>/dev/null || printf '%s\n' "$top" >>"$state/$key"
}

# section <title> <output>: the command and the head of its output.
section() {
  printf '\n$ %s\n%s\n' "$1" "$(printf '%s\n' "$2" | head -n 40)"
}

# check_root <root>: prints the failed commands and their output, or nothing.
check_root() {
  local r="$1" untracked changed layout out failures report=""
  local -a tests=()
  untracked="$(git -C "$r" -c core.quotePath=false ls-files --others --exclude-standard -- frontend 2>/dev/null)"
  changed="$(git -C "$r" -c core.quotePath=false diff --name-only HEAD -- frontend 2>/dev/null)
$untracked"
  layout="$(git -C "$r" -c core.quotePath=false diff --name-only --diff-filter=ADR HEAD -- frontend 2>/dev/null)
$untracked"

  set --
  while IFS= read -r f; do
    [ -f "$r/$f" ] && set -- "$@" "${f#frontend/}"
  done <<<"$(printf '%s\n' "$changed" | grep -E '^frontend/.+\.(js|jsx|ts|tsx|mjs|cjs|mts|cts)$')"
  if [ "$#" -gt 0 ]; then
    out="$(cd "$r/frontend" && NO_COLOR=1 FORCE_COLOR=0 vp lint --no-error-on-unmatched-pattern -f agent "$@" 2>&1)" ||
      report="$report$(section "vp lint -f agent $*" "$out")"
  fi

  if printf '%s\n' "$changed" | grep -qE '^frontend/(lint/|vite\.config\.ts$)'; then
    tests=(lint-config feature-layout)
  elif printf '%s\n' "$layout" | grep -qE '^frontend/apps/[^/]+/src/features/'; then
    tests=(feature-layout)
  fi
  if [ "${#tests[@]}" -gt 0 ]; then
    out="$(cd "$r/frontend" && NO_COLOR=1 FORCE_COLOR=0 vp test run --dir lint --exclude '**/fixtures/**' "${tests[@]}" 2>&1)" || {
      # Vitest prints the passing tests first and the failures after "Failed Tests" or "Failed Suites".
      failures="$(printf '%s\n' "$out" | awk 'NF && /Failed (Tests|Suites)/ { p = 1 } NF && p')"
      report="$report$(section "vp test run --dir lint --exclude '**/fixtures/**' ${tests[*]}" "${failures:-$(printf '%s\n' "$out" | tail -n 40)}")"
    }
  fi

  [ -z "$report" ] || printf '\nIn %s/frontend:%s\n' "$r" "$report"
}

check() {
  local common roots r report=""
  command -v vp >/dev/null 2>&1 || return 0
  common="$(git -C "$root" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || return 0
  roots="$root"
  [ -n "$key" ] && [ -f "$state/$key" ] && roots="$roots
$(cat "$state/$key")"
  find "$state" -type f -mtime +7 -exec rm -f {} + 2>/dev/null

  while IFS= read -r r; do
    [ -d "$r/frontend/node_modules" ] || continue
    [ "$(git -C "$r" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" = "$common" ] || continue
    report="$report$(check_root "$r")"
  done <<<"$(printf '%s\n' "$roots" | awk 'NF && !seen[$0]++')"

  [ -n "$report" ] || return 0
  report="frontend-check: checks on the changed frontend files failed. Fix the causes, rerun each command below until it passes, then finish. Kiro runs this check once per prompt, so it does not report again before you stop.
$report"
  [ "${#report}" -le 2800 ] || report="${report:0:2800}
... (truncated; rerun the command for the full output)"
  jq -n --arg reason "$report" '{decision: "block", reason: $reason}'
}

case "$event" in
  PostFileSave) record ;;
  Stop | SubagentStop) check ;;
esac
exit 0

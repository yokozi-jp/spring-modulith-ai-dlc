#!/usr/bin/env bash
# block-iwe-normalize.test.sh: feeds PreToolUse JSON to the hook and checks the exit code.
# Run: bash .kiro/hooks/block-iwe-normalize.test.sh (task skills-check runs it)

set -u

here="$(cd "$(dirname "$0")" && pwd)"
matcher="$(jq -r '.hooks[0].matcher' "$here/block-iwe-normalize.json")"
nojq="$(mktemp -d)"
trap 'rm -rf "$nojq"' EXIT
failures=0

fail() {
  echo "FAIL: $1"
  failures=$((failures + 1))
}

# expect <code> <label> <input> [PATH] [IWE_ALLOW_NORMALIZE]: run the hook with a PreToolUse JSON.
expect() {
  local want="$1" label="$2" input="$3" path="${4:-$PATH}" allow="${5:-}"
  local err code tool
  err="$(printf '%s' "$input" | PATH="$path" IWE_ALLOW_NORMALIZE="$allow" bash "$here/block-iwe-normalize.sh" 2>&1 >/dev/null)"
  code=$?
  tool="$(printf '%s' "$input" | jq -r '.tool_name // empty' 2>/dev/null)"
  if [ "$code" != "$want" ]; then
    fail "$label (exit $code, want $want)"
  elif [ "$want" = 2 ] && ! { printf '%s' "$err" | grep -qF IWE_ALLOW_NORMALIZE=1 && printf '%s' "$err" | grep -qF docs/knowledge/documentation-authoring.md; }; then
    fail "$label (stderr lacks the way to run it deliberately: $err)"
  elif [ "$want" = 2 ] && [ "$(jq -n --arg tool "$tool" --arg matcher "$matcher" '$tool | test($matcher)')" != true ]; then
    fail "$label (the matcher in block-iwe-normalize.json does not match $tool, so Kiro never runs the hook)"
  fi
}

# shell <tool> <command>: a shell tool's PreToolUse JSON.
shell() { jq -n --arg tool "$1" --arg command "$2" '{tool_name: $tool, tool_input: {command: $command}}'; }

expect 2 "iwe normalize" "$(shell execute_bash 'iwe normalize')"
expect 2 "after cd and &&" "$(shell execute_bash 'cd docs && iwe normalize')"
expect 2 "option before the subcommand" "$(shell execute_bash 'iwe -v 2 normalize')"
expect 2 "through npx" "$(shell execute_bash 'npx @iwe-org/iwe normalize')"
expect 2 "upper case" "$(shell execute_bash 'IWE NORMALIZE')"
expect 2 "on a later line" "$(shell execute_bash $'iwe stats\niwe normalize')"
expect 2 "bash tool name" "$(shell bash 'iwe normalize')"
expect 2 "shell tool name" "$(shell shell 'iwe normalize')"
expect 2 "executeBash tool name" "$(shell executeBash 'iwe normalize')"
expect 2 "arguments.command" '{"tool_name":"execute_bash","tool_input":{"arguments":{"command":"iwe normalize"}}}'
expect 2 "MCP tool" '{"tool_name":"mcp_iwe_iwe_normalize","tool_input":{}}'
expect 2 "MCP tool with the other separator" '{"tool_name":"iwe___normalize","tool_input":{}}'

expect 0 "iwe find" "$(shell execute_bash 'iwe find --query x')"
expect 0 "task okf-check" "$(shell execute_bash 'task okf-check')"
expect 0 "text that mentions normalize" "$(shell execute_bash 'echo normalize')"
expect 0 "a command whose name starts with iwe" "$(shell execute_bash 'iwe-tools normalize')"
expect 0 "another iwe MCP tool" '{"tool_name":"mcp_iwe_iwe_find","tool_input":{}}'
expect 0 "IWE_ALLOW_NORMALIZE=1" "$(shell execute_bash 'iwe normalize')" "$PATH" 1
expect 0 "no command" "$(shell execute_bash '')"
printf '' | bash "$here/block-iwe-normalize.sh" >/dev/null 2>&1 || fail "empty stdin"
printf '%s' '{not json' | bash "$here/block-iwe-normalize.sh" >/dev/null 2>&1 || fail "invalid json"

# The hook reads the tool name itself, but the matcher keeps Kiro from running it for a write tool.
[ "$(jq -n --arg matcher "$matcher" '"fs_write" | test($matcher)')" = false ] || fail "the matcher in block-iwe-normalize.json matches fs_write"

# PATH without jq: only bash, cat, grep, and tr. The hook falls back to the raw payload and still refuses.
for tool in bash cat grep tr; do ln -s "$(command -v "$tool")" "$nojq/$tool"; done
expect 2 "missing jq" "$(shell execute_bash 'iwe normalize')" "$nojq"
expect 0 "missing jq, another command" "$(shell execute_bash 'iwe stats')" "$nojq"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"

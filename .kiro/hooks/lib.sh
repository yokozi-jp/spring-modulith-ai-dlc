# lib.sh: the shared start of the PreToolUse hooks that judge a shell tool's command string.
# Source it after setting $here to the hooks directory. It exits 0 (ALLOW) when stdin is empty, jq is
# missing, or the payload has no command, and otherwise sets $payload and $command_str.
# shellcheck shell=bash disable=SC2154

payload="$(cat 2>/dev/null || true)"
[ -n "$payload" ] || exit 0
command -v jq >/dev/null 2>&1 || exit 0
command_str="$(printf '%s' "$payload" | jq -r '.tool_input.command // .tool_input.arguments.command // empty' 2>/dev/null || true)"
[ -n "$command_str" ] || exit 0

# shell_commands <start directory>: print the simple commands of $command_str (see shell-commands.awk).
shell_commands() { HOOK_COMMAND="$command_str" HOOK_CWD="$1" awk -f "$here/shell-commands.awk"; }

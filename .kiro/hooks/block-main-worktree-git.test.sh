#!/usr/bin/env bash
# block-main-worktree-git.test.sh: feeds PreToolUse JSON to the hook against a temporary main worktree
# and a linked worktree, and checks the exit code.
# Run: bash .kiro/hooks/block-main-worktree-git.test.sh (task skills-check runs it)

set -u

here="$(cd "$(dirname "$0")" && pwd)"
. "$here/../../tooling/scratch-git/scratch-git.sh" || exit 1
hook="$here/block-main-worktree-git.sh"
matcher="$(jq -r '.hooks[0].matcher' "$here/block-main-worktree-git.json" 2>/dev/null)"
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
main="$tmp/main" linked="$tmp/linked" outside="$tmp/outside" nojq="$tmp/nojq"
mkdir -p "$main/sub" "$outside" "$nojq"
git init -q -b main "$main" && touch "$main/sub/a" && git -C "$main" add . && git -C "$main" commit -qm init || exit 1
git -C "$main" worktree add -q -b wt "$linked" || exit 1
ln -s "$main" "$tmp/my main"
failures=0

fail() { echo "FAIL: $1"; failures=$((failures + 1)); }

# expect <code> <label> <cwd> <command> [tool] [PATH]: run the hook with the cwd in tool_input.cwd.
expect() {
  local want="$1" label="$2" cwd="$3" command="$4" tool="${5:-execute_bash}" path="${6:-$PATH}"
  local input err code
  input="$(jq -n --arg tool "$tool" --arg command "$command" --arg cwd "$cwd" \
    '{tool_name: $tool, cwd: "/nonexistent", tool_input: {command: $command, cwd: $cwd}}')"
  err="$(printf '%s' "$input" | PATH="$path" bash "$hook" 2>&1 >/dev/null)"
  code=$?
  if [ "$code" != "$want" ]; then
    fail "$label (exit $code, want $want)"
  elif [ "$want" = 2 ] && ! { printf '%s' "$err" | grep -qF 'git worktree add -b' && printf '%s' "$err" | grep -qF 'docs/tooling/dev-workflow.md'; }; then
    fail "$label (stderr lacks the fix: $err)"
  elif [ "$want" = 2 ] && [ "$(jq -n --arg tool "$tool" --arg matcher "$matcher" '$tool | test($matcher)' 2>/dev/null)" != true ]; then
    fail "$label (the matcher in block-main-worktree-git.json does not match $tool, so Kiro never runs the hook)"
  fi
}

# The command from the session that detached the shared worktree, with the path of the scratch main worktree.
expect 2 "past mistake" "$main" "cd $main; for b in ...; do git diff --stat origin/main...\$b; done; git checkout -q --detach origin/main 2>/dev/null; ..."
expect 2 "cd main && git switch" "$linked" "cd $main && git switch main"
expect 2 "git -C main from a linked cwd" "$linked" "git -C $main checkout -b x"
expect 2 "git checkout in main" "$main" 'git checkout x'
expect 2 "subdirectory of main" "$main" 'cd sub && git reset --hard'
expect 2 "quoted path with a space" "$outside" "cd \"$tmp/my main\" && git stash"
expect 2 "relative cd into main" "$linked" 'cd ../main; git pull'
expect 2 "relative git -C" "$outside" 'git -C ../main rebase origin/main'
expect 2 "later line" "$main" $'git status\ngit merge x'
expect 2 "after the last cd" "$main" "cd $linked && git status; cd $main && git restore a"
expect 2 "sudo and env assignment" "$main" 'GIT_PAGER=cat sudo git clean -fd'
expect 2 "git option before the subcommand" "$main" 'git --no-pager -c core.x=y cherry-pick abc'
expect 2 "absolute path to git" "$main" '/usr/bin/git revert HEAD'
expect 2 "git am" "$main" 'git am < x.patch'
expect 2 "pushd" "$outside" "pushd $main && git checkout x"
expect 2 "cd inside a subshell does not leak" "$main" "(cd $linked && git status) && git checkout x"
expect 2 "cd inside a command substitution does not leak" "$main" "echo \$(cd $linked) && git checkout x"
expect 2 "git in a command substitution" "$linked" "x=\$(git -C $main stash) && echo \$x"
expect 2 "after a heredoc redirect and 2>&1" "$main" $'cat <<EOF 2>&1\nx\nEOF\ngit switch x'
expect 2 "bash tool name" "$main" 'git switch x' bash
expect 2 "shell tool name" "$main" 'git switch x' shell
expect 2 "executeBash tool name" "$main" 'git switch x' executeBash

expect 0 "git checkout in a linked worktree" "$linked" 'git checkout x'
expect 0 "cd linked while cwd is main" "$main" "cd $linked && git checkout x"
expect 0 "relative cd to linked" "$main" 'cd ../linked && git rebase origin/main'
expect 0 "git -C linked from main" "$main" "git -C $linked switch -c y"
expect 0 "git worktree add in main" "$main" 'git worktree add -b b ../d origin/main'
expect 0 "git worktree add then cd into it" "$main" 'git worktree add -b b ../d origin/main && cd ../d && git checkout b'
expect 0 "git status in main" "$main" 'git status'
expect 0 "git diff in main" "$main" 'git diff --stat origin/main...HEAD'
expect 0 "git fetch in main" "$main" 'git fetch origin main'
expect 0 "git log in main" "$main" 'git log --oneline -5'
expect 0 "git branch --list in main" "$main" 'git branch --list'
expect 0 "git stash list in main" "$main" 'git stash list'
expect 0 "checkout --help in main" "$main" 'git checkout --help'
expect 0 "switch -h in main" "$main" 'git switch -h'
expect 0 "subcommand as text" "$main" 'echo git checkout x; grep "git reset" file'
expect 0 "subcommand as a revision" "$main" 'git log checkout'
expect 0 "outside a repository" "$outside" 'git checkout x'
expect 0 "cd to a missing directory" "$main" 'cd ../missing && git checkout x'
expect 0 "cd through a variable" "$main" 'cd "$DIR" && git checkout x'
expect 0 "cd through a command substitution" "$main" "cd \"\$(git -C $linked rev-parse --show-toplevel)\" && git checkout x"
expect 0 "cd to a path built from a command substitution" "$main" "cd \$(dirname $linked)/linked && git checkout x"
expect 0 "git checkout of a computed revision in a linked worktree" "$linked" "git checkout \$(git -C $main rev-parse HEAD)"
expect 0 "git --work-tree" "$outside" "git --work-tree=$main --git-dir=$main/.git checkout x"
expect 0 "no command" "$main" ''
if [ "$(jq -n --arg matcher "$matcher" '"fs_write" | test($matcher)')" = true ]; then
  fail "the matcher in block-main-worktree-git.json matches fs_write"
fi

# The cwd falls back from tool_input.cwd to cwd, then to the hook's working directory.
printf '%s' "{\"tool_name\":\"execute_bash\",\"cwd\":\"$main\",\"tool_input\":{\"command\":\"git switch x\"}}" | bash "$hook" >/dev/null 2>&1
[ $? = 2 ] || fail "payload cwd (exit not 2)"
(cd "$main" && printf '%s' '{"tool_name":"execute_bash","tool_input":{"command":"git switch x"}}' | bash "$hook" >/dev/null 2>&1)
[ $? = 2 ] || fail "PWD fallback (exit not 2)"
(cd "$linked" && printf '%s' '{"tool_name":"execute_bash","tool_input":{"command":"git switch x"}}' | bash "$hook" >/dev/null 2>&1)
[ $? = 0 ] || fail "PWD fallback in a linked worktree (exit not 0)"
printf '%s' "{\"tool_name\":\"execute_bash\",\"tool_input\":{\"arguments\":{\"command\":\"git switch x\"},\"cwd\":\"$main\"}}" | bash "$hook" >/dev/null 2>&1
[ $? = 2 ] || fail "arguments.command (exit not 2)"
printf '' | bash "$hook" >/dev/null 2>&1 || fail "empty stdin"
printf '%s' '{not json' | bash "$hook" >/dev/null 2>&1 || fail "invalid json"

# PATH without jq: only the tools the hook calls besides jq.
for tool in bash cat grep awk git; do ln -s "$(command -v "$tool")" "$nojq/$tool"; done
expect 0 "missing jq" "$main" 'git switch x' execute_bash "$nojq"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"

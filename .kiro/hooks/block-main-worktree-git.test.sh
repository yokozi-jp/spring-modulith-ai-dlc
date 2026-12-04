#!/usr/bin/env bash
# block-main-worktree-git.test.sh: feeds PreToolUse JSON to a copy of the hook inside a temporary main
# worktree, and checks the exit code against that main worktree, a linked worktree, and an unrelated repository.
# Run: bash .kiro/hooks/block-main-worktree-git.test.sh

set -u

here="$(cd "$(dirname "$0")" && pwd)"
. "$here/../../tooling/scratch-git/scratch-git.sh" || exit 1
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
main="$tmp/main" linked="$tmp/linked" other="$tmp/other" outside="$tmp/outside" nojq="$tmp/nojq"
# `-` and `$SUB` are directories in main, so that reading `cd -` or `cd $main/$SUB` literally would refuse.
mkdir -p "$main/sub" "$main/-" "$main/\$SUB" "$main/.kiro/hooks" "$outside" "$nojq"
cp "$here/block-main-worktree-git.sh" "$here/lib.sh" "$here/shell-commands.awk" "$main/.kiro/hooks/" || exit 1
git init -q -b main "$main" && touch "$main/sub/a" && git -C "$main" add . && git -C "$main" commit -qm init || exit 1
git -C "$main" worktree add -q -b wt "$linked" || exit 1
git init -q -b main "$other" && git -C "$other" commit -q --allow-empty -m init || exit 1
ln -s "$main" "$tmp/my main"
echo wip >"$main/wip" # an uncommitted file makes main dirty, which is what the hook refuses in
hook="$main/.kiro/hooks/block-main-worktree-git.sh"
failures=0

fail() { echo "FAIL: $1"; failures=$((failures + 1)); }

# expect <code> <label> <cwd> <command> [PATH]: run the hook with the cwd in tool_input.cwd and HOME=$tmp.
expect() {
  local want="$1" label="$2" cwd="$3" command="$4" path="${5:-$PATH}"
  local input err code
  input="$(jq -n --arg command "$command" --arg cwd "$cwd" \
    '{tool_name: "execute_bash", cwd: "/nonexistent", tool_input: {command: $command, cwd: $cwd}}')"
  err="$(printf '%s' "$input" | HOME="$tmp" PATH="$path" bash "$hook" 2>&1 >/dev/null)"
  code=$?
  if [ "$code" != "$want" ]; then
    fail "$label (exit $code, want $want)"
  elif [ "$want" = 2 ] && ! { printf '%s' "$err" | grep -qF 'git worktree add -b' && printf '%s' "$err" | grep -qF 'docs/tooling/dev-workflow.md'; }; then
    fail "$label (stderr lacks the fix: $err)"
  fi
}

# Kiro runs the hook only for the tool names its matcher matches.
matcher="$(jq -r '.hooks[0].matcher' "$here/block-main-worktree-git.json" 2>/dev/null)"
for tool in execute_bash executeBash shell bash; do
  [ "$(jq -n --arg tool "$tool" --arg matcher "$matcher" '$tool | test($matcher)')" = true ] || fail "the matcher does not match $tool"
done
[ "$(jq -n --arg matcher "$matcher" '"fs_write" | test($matcher)')" = false ] || fail "the matcher matches fs_write"

# The command from the session that detached the shared worktree, from main and through `cd <main>`.
past="cd $main; for b in ...; do git diff --stat origin/main...\$b; done; git checkout -q --detach origin/main 2>/dev/null; ..."
expect 2 "past mistake in main" "$main" "$past"
expect 2 "past mistake from a linked worktree" "$linked" "$past"
for sub in am apply bisect checkout checkout-index cherry-pick clean merge pull read-tree rebase reset restore revert rm sparse-checkout stash switch; do
  expect 2 "git $sub in main" "$main" "git $sub x"
done
expect 2 "gh pr checkout in main" "$main" 'gh pr checkout 1'
expect 2 "git -C main from a linked cwd" "$linked" "git -C $main checkout -b x"
expect 2 "subdirectory of main" "$main" 'cd sub && git reset --hard'
expect 2 "double-quoted path with a space" "$outside" "cd \"$tmp/my main\" && git stash"
expect 2 "single-quoted path with a space" "$outside" "cd '$tmp/my main' && git stash"
expect 2 "backslash-escaped space" "$outside" "cd ${tmp// /\\ }/my\\ main && git stash"
expect 2 "relative cd into main" "$linked" 'cd ../main; git pull'
expect 2 "relative git -C" "$outside" 'git -C ../main rebase origin/main'
expect 2 "cd ~" "$linked" 'cd ~/main && git checkout x'
expect 2 "bare cd goes home" "$linked" 'cd; cd main && git checkout x'
expect 2 "cd -P and cd --" "$linked" "cd -P $linked && cd -- $main && git checkout x"
expect 2 "pushd" "$outside" "pushd $main && git checkout x"
expect 2 "later line" "$main" $'git status\ngit merge x'
expect 2 "after the last cd" "$main" "cd $linked && git status; cd $main && git restore a"
for prefix in 'GIT_PAGER=cat' 'sudo -u root' 'env -i A=b' 'command' 'builtin' 'exec' 'nohup' 'time' 'timeout -k 5 10' 'nice -n 5' 'ionice -c 3' 'stdbuf -o L' 'setsid' 'xargs -I {}' \
  'do' 'then' 'else' 'elif' 'if' 'while' 'until' '!' '{'; do
  expect 2 "after $prefix" "$main" "$prefix git checkout x"
done
expect 2 "git option before the subcommand" "$main" 'git --no-pager -c core.x=y cherry-pick abc'
expect 2 "absolute path to git" "$main" '/usr/bin/git revert HEAD'
expect 2 "cd inside a subshell does not leak" "$main" "(cd $linked && git status) && git checkout x"
expect 2 "cd inside a command substitution does not leak" "$main" "echo \$(cd $linked) \`cd $linked\` && git checkout x"
expect 2 "cd before a pipe does not leak" "$main" "cd $linked | cat; git checkout x"
expect 2 "cd in the background does not leak" "$main" "cd $linked & git checkout x"
expect 2 "git in a command substitution" "$linked" "x=\"\$(git -C $main stash)\" && echo \$x"
expect 2 "git in the substitution of a cd runs before the cd" "$main" "cd \"\$(git stash; echo $linked)\""
expect 2 "after a heredoc whose body has an apostrophe" "$main" $'cat > /tmp/m <<\'EOF\'\nfix: don\'t touch\nEOF\ngit checkout x'
hook="$linked/.kiro/hooks/block-main-worktree-git.sh" expect 2 "copy of the hook in a linked worktree" "$main" 'git checkout x'

expect 0 "git checkout in a linked worktree" "$linked" 'git checkout x'
expect 0 "gh pr checkout in a linked worktree" "$linked" 'gh pr checkout 1'
expect 0 "main worktree of an unrelated repository" "$other" 'git checkout x'
expect 0 "git -C an unrelated repository from main" "$main" "git -C $other switch -c y"
expect 0 "cd linked while cwd is main" "$main" "cd $linked && git checkout x"
expect 0 "relative cd to linked" "$main" 'cd ../linked && git rebase origin/main'
expect 0 "git -C linked from main" "$main" "git -C $linked switch -c y"
expect 0 "git worktree add then cd into it" "$main" 'git worktree add -b b ../d origin/main && cd ../d && git checkout b'
expect 0 "read-only git in main" "$main" 'git status; git diff --stat origin/main...HEAD; git fetch origin main; git log checkout; git branch --list'
expect 0 "git stash list and show in main" "$main" 'git stash list; git stash show -p'
expect 0 "git bisect log in main" "$main" 'git bisect log'
expect 0 "--help and -h in main" "$main" 'git checkout --help; git switch -h'
expect 0 "subcommand as text" "$main" 'echo git checkout x; grep "git reset" file'
expect 0 "heredoc body line that starts with git merge" "$main" $'cat <<-EOF\n\tgit merge x\n\tEOF'
expect 0 "comment that hides a separator" "$main" 'echo x # ; git checkout x'
expect 0 "outside a repository" "$outside" 'git checkout x'
expect 0 "cd to a missing directory" "$main" 'cd ../missing && git checkout x'
expect 0 "cd through a variable" "$linked" "cd $main/\$SUB && git checkout x; cd \"$main/\$SUB\" && git checkout x"
expect 0 "cd through a command substitution" "$linked" "cd $main/\$(echo sub) && git checkout x"
expect 0 "cd -" "$main" 'cd -; git checkout x'
expect 0 "popd" "$linked" "pushd $main && popd && git checkout x"
expect 0 "git --git-dir and --work-tree" "$main" "git --git-dir=$main/.git --work-tree=$main checkout x"
expect 0 "no command" "$main" ''

# The cwd falls back from tool_input.cwd to cwd, then to the hook's working directory.
printf '%s' "{\"tool_name\":\"execute_bash\",\"cwd\":\"$main\",\"tool_input\":{\"command\":\"git switch x\"}}" | bash "$hook" >/dev/null 2>&1
[ $? = 2 ] || fail "payload cwd (exit not 2)"
(cd "$main" && printf '%s' '{"tool_name":"execute_bash","tool_input":{"command":"git switch x"}}' | bash .kiro/hooks/block-main-worktree-git.sh >/dev/null 2>&1)
[ $? = 2 ] || fail "PWD fallback with the relative path Kiro runs (exit not 2)"
(cd "$linked" && printf '%s' '{"tool_name":"execute_bash","tool_input":{"command":"git switch x"}}' | bash .kiro/hooks/block-main-worktree-git.sh >/dev/null 2>&1)
[ $? = 0 ] || fail "PWD fallback in a linked worktree (exit not 0)"
printf '%s' "{\"tool_name\":\"execute_bash\",\"tool_input\":{\"arguments\":{\"command\":\"git switch x\"},\"cwd\":\"$main\"}}" | bash "$hook" >/dev/null 2>&1
[ $? = 2 ] || fail "arguments.command (exit not 2)"
printf '' | bash "$hook" >/dev/null 2>&1 || fail "empty stdin"
printf '%s' '{not json' | bash "$hook" >/dev/null 2>&1 || fail "invalid json"

# PATH without jq: only the tools the hook calls besides jq.
for tool in bash cat grep awk git; do ln -s "$(command -v "$tool")" "$nojq/$tool"; done
expect 0 "missing jq" "$main" 'git switch x' "$nojq"

# A free main worktree (clean, on main) may switch branches. A clean one on a feature branch belongs to a session.
rm "$main/wip"
expect 0 "git switch -c in a clean main on main" "$main" 'git switch -c featA origin/main'
git -C "$main" switch -q -c featA
expect 2 "git switch -c in a clean main on a feature branch" "$main" 'git switch -c featB'
expect 2 "git checkout --detach in a clean main on a feature branch" "$main" 'git checkout -q --detach origin/main'
expect 2 "git reset in a clean main on a feature branch" "$main" 'git reset --hard HEAD~1'
expect 0 "owner gives main back with git switch main" "$main" 'git switch main'
expect 0 "owner gives main back with git checkout main" "$main" 'git checkout main'
expect 2 "git clean in a clean main on main" "$main" 'git switch -q main; git clean -fdx'
git -C "$main" switch -q main
expect 2 "git clean in a clean main" "$main" 'git clean -fdx'
echo wip >"$main/wip"
expect 2 "git switch in a dirty main on main" "$main" 'git switch main'
git -C "$main" switch -q -c featC
expect 2 "git switch main in a dirty main on a feature branch" "$main" 'git switch main'
git -C "$main" add wip
expect 2 "staged change in main" "$main" 'git switch main'

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"

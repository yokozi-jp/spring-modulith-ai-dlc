#!/usr/bin/env bash
# block-main-worktree-writes.test.sh: feeds PreToolUse JSON to a copy of the hook inside a temporary main
# worktree, and checks the exit code against a clean main, a dirty main, a feature branch, a linked worktree,
# an ignored file, and an unrelated repository.
# Run: bash .kiro/hooks/block-main-worktree-writes.test.sh (task skills-check runs it)

set -u

here="$(cd "$(dirname "$0")" && pwd)"
. "$here/../../tooling/scratch-git/scratch-git.sh" || exit 1
tmp="$(mktemp -d)" || exit 1
trap 'rm -rf "$tmp"' EXIT
main="$tmp/main" linked="$tmp/linked" other="$tmp/other" nojq="$tmp/nojq"
mkdir -p "$main/.kiro/hooks" "$main/sub" "$nojq"
cp "$here/block-main-worktree-writes.sh" "$main/.kiro/hooks/" || exit 1
printf '.env\n' >"$main/.gitignore"
git init -q -b main "$main" && touch "$main/sub/a" && git -C "$main" add . && git -C "$main" commit -qm init || exit 1
git -C "$main" worktree add -q -b wt "$linked" || exit 1
git init -q -b main "$other" && git -C "$other" commit -q --allow-empty -m init || exit 1
matcher="$(jq -r '.hooks[0].matcher' "$here/block-main-worktree-writes.json")"
[ "$matcher" = "$(jq -r '.hooks[0].matcher' "$here/block-generated-writes.json")" ] || { echo "FAIL: the matcher differs from block-generated-writes.json"; exit 1; }
failures=0

fail() { echo "FAIL: $1"; failures=$((failures + 1)); }

# expect <code> <label> <tool> <path> [fix-substring] [PATH]: run the hook from the main worktree root, as Kiro does.
expect() {
  local want="$1" label="$2" tool="$3" path="$4" fix="${5:-}" bin="${6:-$PATH}"
  local input err code
  input="$(jq -n --arg tool "$tool" --arg path "$path" '{tool_name: $tool, tool_input: {path: $path}}')"
  err="$(cd "$main" && printf '%s' "$input" | PATH="$bin" bash .kiro/hooks/block-main-worktree-writes.sh 2>&1 >/dev/null)"
  code=$?
  if [ "$code" != "$want" ]; then
    fail "$label (exit $code, want $want)"
  elif [ "$want" = 2 ] && ! printf '%s' "$err" | grep -qF -- "$fix"; then
    fail "$label (stderr lacks '$fix': $err)"
  elif [ "$want" = 2 ] && [ "$(jq -n --arg tool "$tool" --arg matcher "$matcher" '$tool | test($matcher)')" != true ]; then
    fail "$label (the matcher does not match $tool, so Kiro never runs the hook)"
  fi
}

# The first write of a session that has not cut a branch yet: the past mistake.
expect 2 "fs_write in a clean main on main" fs_write README.md 'The worktree is free'
expect 2 "str_replace with an absolute path" str_replace "$main/sub/a" 'The worktree is free'
expect 2 "new file in a clean main" fs_write sub/new.txt 'The worktree is free'
expect 2 "new file under a directory that does not exist yet" fs_write new/dir/f.txt 'The worktree is free'
expect 2 "delete_file in main" delete_file sub/a 'The worktree is free'
expect 2 "smart_relocate source path" smart_relocate sub/a 'The worktree is free'
expect 2 "edit_code" edit_code sub/a 'The worktree is free'
expect 0 "git-ignored file in main" fs_write .env
expect 0 "linked worktree" fs_write "$linked/README.md"
expect 0 "unrelated repository" fs_write "$other/README.md"
expect 0 "path outside any repository" fs_write "$tmp/outside.txt"
expect 0 "read tool" fs_read README.md
expect 0 "no path" fs_write ''

echo wip >"$main/wip"
expect 2 "dirty main on main" fs_write sub/a 'git worktree add -b'

git -C "$main" add wip && git -C "$main" commit -qm wip && git -C "$main" switch -q -c featA
expect 0 "main worktree on a feature branch" fs_write sub/a
# A linked worktree on main (the main worktree is on a feature branch) is not the main worktree.
git -C "$main" worktree add -q "$tmp/onmain" main || fail "setup"
expect 0 "linked worktree on main" fs_write "$tmp/onmain/README.md"
git -C "$main" worktree remove --force "$tmp/onmain"

for tool in fs_write fsWrite write str_replace strReplace fs_append fsAppend delete_file deleteFile; do
  [ "$(jq -n --arg tool "$tool" --arg matcher "$matcher" '$tool | test($matcher)')" = true ] || fail "the matcher does not match $tool"
done
[ "$(jq -n --arg matcher "$matcher" '"fs_read" | test($matcher)')" = false ] || fail "the matcher matches fs_read"

git -C "$main" switch -q main
printf '' | bash "$main/.kiro/hooks/block-main-worktree-writes.sh" >/dev/null 2>&1 || fail "empty stdin"
printf '%s' '{not json' | bash "$main/.kiro/hooks/block-main-worktree-writes.sh" >/dev/null 2>&1 || fail "invalid json"
for tool in bash cat grep dirname tr git; do ln -s "$(command -v "$tool")" "$nojq/$tool"; done
expect 0 "missing jq" fs_write README.md '' "$nojq"

[ "$failures" = 0 ] || exit 1
echo "block-main-worktree-writes: ok"

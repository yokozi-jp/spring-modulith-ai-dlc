#!/usr/bin/env bash
# block-main-worktree-git.sh: PreToolUse guard that refuses a command that switches the branch or changes
# the working tree in this repository's main worktree, which several sessions share
# (docs/tooling/dev-workflow.md, "git worktreeで作業するとき"). Behavior and limits: docs/agents/kiro-hooks.md.
#
# Contract: read the harness PreToolUse JSON on stdin, print a reason to
# stderr and exit 2 to REFUSE, exit 0 to ALLOW. Anything that cannot be judged ALLOWS.
#
# ponytail: shell-commands.awk is a tokenizer, not a shell parser. A directory it cannot know (a path
# with `$`, `cd -`, `popd`, `--git-dir`, `--work-tree`, `git -C ""`), a wrapper option it does not know
# (`sudo --user x git ...`), the words after a command substitution (`git -c k=$(...) checkout x`), and
# a git call behind `bash -c`, `eval`, an alias, a function, or a script file pass. The hook steers an
# agent that follows the docs; rebuild on a shell parser (for example `shfmt --to-json`) if a real
# session passes it by one of these.

set -u
[[ $0 == */* ]] && here="${0%/*}" || here=.
# shellcheck source-path=SCRIPTDIR source=lib.sh
. "$here/lib.sh"
start_dir="$(printf '%s' "$payload" | jq -r '.tool_input.cwd // .cwd // empty' 2>/dev/null || true)"
[ -n "$start_dir" ] || start_dir="$PWD"
own_common_dir="$(git -C "$here" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || exit 0

# Print "<directory>\t<command>" for each command that would change the working tree.
calls="$(shell_commands "$start_dir" | awk -F'\t' '
  { label = "" }
  $2 == "git" && $3 ~ /^(am|apply|bisect|checkout|checkout-index|cherry-pick|clean|merge|pull|read-tree|rebase|reset|restore|revert|rm|sparse-checkout|stash|switch)$/ \
    && !($3 == "stash" && $4 ~ /^(list|show)$/) && !($3 == "bisect" && $4 ~ /^(log|view|visualize)$/) { label = "git " $3 }
  $2 == "gh" && $3 == "pr" && $4 == "checkout" { label = "gh pr checkout" }
  label != "" && $1 != "" {
    for (k = 3; k <= NF; k++) if ($k == "--help" || $k == "-h") next
    print $1 "\t" label
  }')" || exit 0

while IFS=$'\t' read -r dir label; do
  [ -d "$dir" ] || continue
  info="$(git -C "$dir" rev-parse --is-inside-work-tree --path-format=absolute --git-dir --git-common-dir 2>/dev/null)" || continue
  { read -r inside; read -r git_dir; read -r common_dir; } <<<"$info"
  [ "$inside" = true ] && [ "$git_dir" = "$common_dir" ] && [ "$common_dir" = "$own_common_dir" ] || continue
  {
    echo "block-main-worktree-git: refused. \`$label\` would run in the main worktree ($dir), which several sessions share. Switching the branch there moves the other sessions' uncommitted changes onto it (docs/tooling/dev-workflow.md, \"git worktreeで作業するとき\")."
    echo "Create your own worktree from origin/main and run the command there:"
    echo "  git worktree add -b <branch> ../<dir> origin/main && cd ../<dir>"
  } 1>&2
  exit 2
done <<<"$calls"

exit 0

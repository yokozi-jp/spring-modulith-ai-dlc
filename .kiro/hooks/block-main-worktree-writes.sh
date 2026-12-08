#!/usr/bin/env bash
# block-main-worktree-writes.sh: PreToolUse guard that refuses an agent write to a file in this repository's
# main worktree while it is on the main branch.
#
# block-main-worktree-git.sh counts a main worktree with uncommitted changes as used by another session and
# refuses `git switch -c` there. An agent that edits first and cuts the branch afterwards therefore locks
# itself out. Refusing the first write, and naming the branch command, keeps the order right.
# Behavior and limits: docs/agents/kiro-hooks.md.
#
# Contract: read the harness PreToolUse JSON on stdin, print a reason to stderr and exit 2 to REFUSE,
# exit 0 to ALLOW. Anything that cannot be judged ALLOWS.
# The tool and path-field selection is the same as block-generated-writes.sh.
#
# ponytail: a main worktree on a branch other than main passes, because the hook cannot tell whose branch it is.
# Shell redirections, `bash -c`, and the iwe_create MCP tool bypass it. block-main-worktree-git.sh stays the net for git commands.

set -u

payload="$(cat 2>/dev/null || true)"
[ -n "$payload" ] || exit 0
command -v jq >/dev/null 2>&1 || exit 0

root="$(cd "$(dirname "$0")/../.." && pwd)"
own_common_dir="$(git -C "$root" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" || exit 0

tool_name="$(printf '%s' "$payload" | jq -r '.tool_name // empty' 2>/dev/null | tr '[:upper:]' '[:lower:]' || true)"
case "$tool_name" in
  *write* | *replace* | *append* | *delete* | *edit* | *create* | *rename* | *relocate*) ;;
  code)
    case "$(printf '%s' "$payload" | jq -r '.tool_input.operation // empty' 2>/dev/null || true)" in
      rename_symbol | format_code) ;;
      *) exit 0 ;;
    esac
    ;;
  *) exit 0 ;;
esac

paths="$(printf '%s' "$payload" | jq -r '.tool_input | (.path, .file_path, .filePath, .targetFile, .file, .sourcePath, .destinationPath) | strings' 2>/dev/null || true)"
while IFS= read -r path; do
  [ -n "$path" ] || continue
  case "$path" in /*) ;; *) path="$root/$path" ;; esac
  # The nearest existing directory holds the repository the file would join.
  dir="$(dirname "$path")"
  while [ ! -d "$dir" ] && [ "$dir" != / ]; do dir="$(dirname "$dir")"; done
  info="$(git -C "$dir" rev-parse --is-inside-work-tree --path-format=absolute --git-dir --git-common-dir 2>/dev/null)" || continue
  { read -r inside; read -r git_dir; read -r common_dir; } <<<"$info"
  [ "$inside" = true ] && [ "$git_dir" = "$common_dir" ] && [ "$common_dir" = "$own_common_dir" ] || continue
  [ "$(git -C "$dir" symbolic-ref -q --short HEAD 2>/dev/null)" = main ] || continue
  git -C "$dir" check-ignore -q "$path" 2>/dev/null && continue
  top="$(git -C "$dir" rev-parse --show-toplevel)"
  {
    echo "block-main-worktree-writes: refused. $path is in the main worktree ($top), which is on main. A write there makes the worktree look used by another session, and \`git switch -c\` is refused afterwards (docs/tooling/dev-workflow.md, \"git worktreeで作業するとき\")."
    if [ -z "$(git -C "$dir" --no-optional-locks status --porcelain --untracked-files=normal 2>/dev/null)" ]; then
      echo "The worktree is free. Cut your branch first, then write again:"
      echo "  git fetch origin main && git switch -c <branch> origin/main"
      echo "If you already work in your own worktree, write under that path instead."
    else
      echo "The worktree has uncommitted changes, so another session may be using it. Create your own worktree from origin/main:"
      echo "  git worktree add -b <branch> ../<dir> origin/main && cd ../<dir>"
    fi
  } 1>&2
  exit 2
done <<<"$paths"

exit 0

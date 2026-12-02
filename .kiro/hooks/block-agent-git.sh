#!/usr/bin/env bash
# block-agent-git.sh: PreToolUse guard that refuses an agent's direct `git commit` and `git push`.
#
# The agent commits and pushes only through `task agent-commit`, `task agent-push`, and
# `task agent-wait` (docs/tooling/dev-workflow.md). Those tasks run Lefthook past the tool
# call's time limit and commit from a copy of the index (ADR-091), which a direct git call skips.
# The tasks run git inside their own scripts, so this hook never sees that git call.
#
# Contract: read the harness PreToolUse JSON on stdin, print a reason to
# stderr and exit 2 to REFUSE, exit 0 to ALLOW. Anything that cannot be judged ALLOWS.
# A simple command of the shell tool's command string (shell-commands.awk) whose git subcommand is
# `commit` or `push` is refused. Behavior and limits: docs/agents/kiro-hooks.md.
#
# ponytail: shell-commands.awk is a tokenizer, not a shell parser, so `bash -c "git push"`, `eval`, an
# alias, a function, a git call inside a script file, and the words after a command substitution
# (`git -c k=$(...) push`) pass. The hook steers an agent that follows the docs; rebuild on a shell
# parser (for example `shfmt --to-json`) if a real session passes it by one of these.

set -u
[[ $0 == */* ]] && here="${0%/*}" || here=.
# shellcheck source-path=SCRIPTDIR source=lib.sh
. "$here/lib.sh"

if shell_commands "" | awk -F'\t' '$2 == "git" && ($3 == "commit" || $3 == "push") { found = 1 } END { exit !found }'; then
  {
    echo "block-agent-git: refused. Do not run \`git commit\` or \`git push\` directly. Commit and push with the Tasks that wait for the hooks (docs/tooling/dev-workflow.md):"
    echo "  task agent-commit -- <message file> <path>... && task agent-wait"
    echo "  task agent-push && task agent-wait"
    echo "In Kiro Web, run \`source docs/local-env-setup/kiro-web.sh\` first and put \`AGENT_GIT_WAIT_SECONDS=1500\` before \`task agent-wait\`."
  } 1>&2
  exit 2
fi

exit 0

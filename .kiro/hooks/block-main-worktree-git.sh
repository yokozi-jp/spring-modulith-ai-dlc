#!/usr/bin/env bash
# block-main-worktree-git.sh: PreToolUse guard that refuses a git subcommand that changes the checkout or
# the working tree when it would run in the main worktree.
#
# Several sessions share the main worktree (the first line of `git worktree list`). Switching the branch
# there moves the other sessions' uncommitted changes onto it, so an agent changes, commits, and tests
# only in its own worktree (docs/tooling/dev-workflow.md, "git worktreeで作業するとき").
#
# Contract: read the harness PreToolUse JSON on stdin, print a reason to
# stderr and exit 2 to REFUSE, exit 0 to ALLOW.
# Only a shell tool's command string is judged. It is split into simple commands at `;`, `&`, `|`,
# newlines, `(`, `)`, `$(`, and backticks, with single quotes, double quotes, and backslashes kept.
# Refused subcommands: checkout, switch, reset, rebase, merge, pull, stash (except `stash list` and
# `stash show`), cherry-pick, revert, restore, clean, am, unless `--help` or `-h` is given.
# `git worktree` and every other subcommand pass, so `git worktree add` from the main worktree works.
# Effective directory of a git call: its `-C <path>` options, applied on top of the directory that the
# last earlier `cd <path>` or `pushd <path>` set; that starts from `.tool_input.cwd`, else `.cwd`,
# else $PWD. A relative path resolves against the directory before it. A subshell's cd ends at `)`.
# The directory is the main worktree when it is inside a work tree and its git dir is the common dir.
#
# Fail-open: no stdin, invalid JSON, missing jq, no command, or a directory that cannot be resolved
# (a path with `$` or a backtick, `cd -`, `popd`, `--git-dir`, `--work-tree`, a missing directory,
# a directory outside a repository) ALLOWS.
#
# ponytail: this is a small tokenizer, not a shell parser. Heredoc bodies are read as commands, so a
# body line `git checkout x` is judged. `bash -c "..."`, `eval`, aliases, functions, and git calls made
# inside a script file pass. The hook steers an agent that follows the docs; it does not stop a
# deliberate bypass.

set -u

payload="$(cat 2>/dev/null || true)"
[ -n "$payload" ] || exit 0
command -v jq >/dev/null 2>&1 || exit 0

command_str="$(printf '%s' "$payload" | jq -r '.tool_input.command // .tool_input.arguments.command // empty' 2>/dev/null || true)"
[ -n "$command_str" ] || exit 0
start_dir="$(printf '%s' "$payload" | jq -r '.tool_input.cwd // .cwd // empty' 2>/dev/null || true)"
[ -n "$start_dir" ] || start_dir="$PWD"

# Print "<effective directory>\t<subcommand>" for each git call that would change the working tree.
calls="$(HOOK_COMMAND="$command_str" HOOK_CWD="$start_dir" awk '
function resolve(base, p, dyn) {
  if (dyn || p == "" || p == "-") return ""
  if (p ~ /^~(\/|$)/) p = ENVIRON["HOME"] substr(p, 2)
  if (p ~ /^\//) return p
  return base == "" ? "" : base "/" p
}
function end_word() {
  if (inword) { if (skip) skip = 0; else { nw++; W[nw] = word; D[nw] = dyn } }
  word = ""; inword = 0; dyn = 0
}
function end_segment(   k, j, w, dir, sub_) {
  end_word(); skip = 0
  k = 1
  while (k <= nw && (W[k] ~ /^[A-Za-z_][A-Za-z0-9_]*=/ || W[k] ~ /^(sudo|env|command|builtin|time|exec|nohup|do|then|else|elif|if|while|until|!|\{)$/)) k++
  if (k <= nw) {
    w = W[k]
    if (w == "cd" || w == "pushd") {
      k++
      while (k <= nw && W[k] ~ /^-./) k++
      cur = k > nw ? (w == "cd" ? ENVIRON["HOME"] : "") : resolve(cur, W[k], D[k])
    } else if (w == "popd") {
      cur = ""
    } else if (w == "git" || w ~ /\/git$/) {
      dir = cur; k++
      while (k <= nw && W[k] ~ /^-/) {
        if (W[k] == "-C") { k++; dir = resolve(dir, W[k], D[k]) }
        else if (W[k] ~ /^--(git-dir|work-tree)(=|$)/) { if (W[k] !~ /=/) k++; dir = "" }
        else if (W[k] ~ /^(-c|--namespace|--config-env)$/) k++
        k++
      }
      sub_ = W[k]
      if (dir != "" && sub_ ~ /^(checkout|switch|reset|rebase|merge|pull|stash|cherry-pick|revert|restore|clean|am)$/ \
          && !(sub_ == "stash" && W[k + 1] ~ /^(list|show)$/)) {
        for (j = k + 1; j <= nw; j++) if (W[j] == "--help" || W[j] == "-h") sub_ = ""
        if (sub_ != "") print dir "\t" sub_
      }
    }
  }
  delete W; delete D; nw = 0
}
# $( and backticks start a nested command whose result makes the outer word dynamic; ( starts a subshell.
function push(type,   k, saved) {
  if (type == "sub") end_segment()
  saved = ""
  for (k = 1; k <= nw; k++) saved = saved W[k] "\035" D[k] "\034"
  sp++; T[sp] = type; S[sp] = saved; SW[sp] = word; SK[sp] = skip; C[sp] = cur
  delete W; delete D; nw = 0; word = ""; inword = 0; dyn = 0; skip = 0
}
function pop(   n, parts, k, f) {
  end_segment()
  cur = C[sp]
  if (T[sp] != "sub") {
    n = split(S[sp], parts, "\034")
    for (k = 1; k < n; k++) { split(parts[k], f, "\035"); nw++; W[nw] = f[1]; D[nw] = f[2] }
    word = SW[sp]; inword = 1; dyn = 1; skip = SK[sp]
  }
  sp--
}
BEGIN {
  s = ENVIRON["HOOK_COMMAND"]; cur = ENVIRON["HOOK_CWD"]; n = length(s); sp = 0; nw = 0
  for (i = 1; i <= n; i++) {
    c = substr(s, i, 1)
    if (q == "\047") { if (c == "\047") q = ""; else word = word c; continue }
    if (q == "\"") {
      if (c == "\\" && i < n) { word = word substr(s, ++i, 1); continue }
      if (c == "\"") { q = ""; continue }
      if (c == "$" || c == "`") dyn = 1
      word = word c; continue
    }
    if (c == "\\") { if (substr(s, i + 1, 1) != "\n") { word = word substr(s, i + 1, 1); inword = 1 } i++; continue }
    if (c == "\047" || c == "\"") { q = c; inword = 1; continue }
    if (c == "$" && substr(s, i + 1, 1) == "(") { i++; push("cmd"); continue }
    if (c == "`") { if (sp > 0 && T[sp] == "tick") pop(); else push("tick"); continue }
    if (c == "(") { push("sub"); continue }
    if (c == ")") { if (sp > 0 && T[sp] != "tick") pop(); else end_segment(); continue }
    if (c == " " || c == "\t") { end_word(); continue }
    if (c == ";" || c == "&" || c == "|" || c == "\n") { end_segment(); continue }
    if (c == ">" || c == "<") {
      if (word ~ /^[0-9]+$/) { word = ""; inword = 0 } else end_word()
      while (substr(s, i + 1, 1) ~ /[<>&]/) i++
      skip = 1; continue
    }
    if (c == "#" && !inword) { while (i < n && substr(s, i + 1, 1) != "\n") i++; continue }
    if (c == "$") dyn = 1
    word = word c; inword = 1
  }
  while (sp > 0) pop()
  end_segment()
}' 2>/dev/null)" || exit 0

while IFS=$'\t' read -r dir sub; do
  [ -n "$dir" ] && [ -d "$dir" ] || continue
  info="$(git -C "$dir" rev-parse --is-inside-work-tree --path-format=absolute --git-dir --git-common-dir 2>/dev/null)" || continue
  { read -r inside; read -r git_dir; read -r common_dir; } <<<"$info"
  [ "$inside" = true ] && [ "$git_dir" = "$common_dir" ] || continue
  {
    echo "block-main-worktree-git: refused. \`git $sub\` would run in the main worktree ($dir), which several sessions share. Switching the branch there moves the other sessions' uncommitted changes onto it (docs/tooling/dev-workflow.md, \"git worktreeで作業するとき\")."
    echo "Create your own worktree from origin/main and run the command there:"
    echo "  git worktree add -b <branch> ../<dir> origin/main && cd ../<dir>"
  } 1>&2
  exit 2
done <<<"$calls"

exit 0

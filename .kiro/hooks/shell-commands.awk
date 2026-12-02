# shell-commands.awk: splits a shell tool's command string into simple commands for the PreToolUse hooks.
#
# Input: ENVIRON["HOOK_COMMAND"], the command string, and ENVIRON["HOOK_CWD"], the directory it starts in
# (may be empty). Output: one line per simple command, "<dir>\t<word>\t<word>...", without the keywords,
# environment assignments, and wrappers before the command word. For git, the command word is "git" and
# git's own options are dropped: `-C <path>` moves <dir>, `--git-dir` and `--work-tree` empty it.
# <dir> is the directory the command runs in, or "" when it cannot be known.
#
# Commands end at `;`, `&`, `|`, newlines, and brackets. A `cd` or `pushd` moves the directory of the
# commands after it, except inside `( ... )`, `$( ... )`, backticks, a pipeline, or a list run with `&`,
# which run in a subshell. A word with `$` or a backtick has no known value, so a cd to it empties <dir>.
# Quotes, backslashes, `#` comments, redirections, and heredoc bodies are skipped as the shell does.

# resolve: the directory that `cd p` from base reaches, or "" when it cannot be known.
function resolve(base, p, dyn) {
  if (dyn || p == "" || p == "-") return ""
  if (p ~ /^~(\/|$)/) p = ENVIRON["HOME"] substr(p, 2)
  if (p ~ /^\//) return p
  return base == "" ? "" : base "/" p
}

# skip_options: the index of the first word from k that is not an option. Letters in takes_arg are options
# whose argument is the next word.
function skip_options(k, takes_arg) {
  for (; k <= nw && W[k] ~ /^-/; k++) {
    if (W[k] == "--") return k + 1
    if (length(W[k]) == 2 && index(takes_arg, substr(W[k], 2, 1))) k++
  }
  return k
}

# run: apply a cd, pushd, or popd to cur, or print the command.
function run(   k, w, dir, out) {
  k = 1
  while (k <= nw) {
    if (W[k] ~ /^[A-Za-z_][A-Za-z0-9_]*=/) k++
    else if (W[k] in PREFIX) { k = skip_options(k + 1, PREFIX[W[k]]) + (W[k] == "timeout") }
    else break
  }
  if (k > nw) return
  w = W[k++]
  if (w == "cd" || w == "pushd") {
    while (k <= nw && W[k] ~ /^-./) k++
    cur = k <= nw ? resolve(cur, W[k], D[k]) : w == "cd" ? ENVIRON["HOME"] : ""
    return
  }
  if (w == "popd") { cur = ""; return }
  dir = cur
  if (w == "git" || w ~ /\/git$/) {
    w = "git"
    for (; k <= nw && W[k] ~ /^-/; k++) {
      if (W[k] == "-C") { k++; dir = resolve(dir, W[k], D[k]) }
      else if (W[k] ~ /^--(git-dir|work-tree)(=|$)/) { if (W[k] !~ /=/) k++; dir = "" }
      else if (W[k] ~ /^(-c|--namespace|--config-env)$/) k++
    }
  }
  out = dir "\t" w
  for (; k <= nw; k++) { gsub(/[\t\n]/, " ", W[k]); out = out "\t" W[k] }
  print out
}

function end_word() {
  if (inword && !emitted && !skip) { nw++; W[nw] = word; D[nw] = dyn }
  if (inword) skip = 0
  word = ""; inword = 0; dyn = 0
}

# flush: run the words collected so far, unless enter() already ran them.
function flush() {
  end_word()
  if (!emitted) run()
  delete W; delete D; nw = 0; skip = 0; emitted = 0
}

# end_segment: end a simple command at the separator sep (";", "&&", "||", "|", or "&").
function end_segment(sep,   before) {
  before = cur
  flush()
  if (piped || sep == "|") cur = before
  if (sep == "&") cur = list_cur
  piped = (sep == "|")
  if (sep != "|" && sep != "&&" && sep != "||") list_cur = cur
}

# enter: start "(" a subshell, or "$(" or "`" a command substitution, optionally inside double quotes ("\"$(").
# The command around a substitution runs now with the substitution as a word of unknown value, and the
# words after the closing bracket are dropped. The inner commands start in the directory before it.
function enter(kind,   before) {
  before = cur
  if (kind != "(") { inword = 1; dyn = 1 }
  flush()
  depth++; KIND[depth] = kind; AFTER[depth] = cur; LIST[depth] = list_cur
  cur = list_cur = before; q = ""
}

function leave() {
  end_segment(";")
  cur = AFTER[depth]; list_cur = LIST[depth]
  q = KIND[depth] ~ /^"/ ? "\"" : ""
  emitted = 1
  depth--
}

# queue_heredoc: remember the delimiter of the `<<` at i, so that the next newline skips the body.
function queue_heredoc(   rest) {
  rest = substr(s, i + 2)
  HS[nh + 1] = rest ~ /^-/
  sub(/^-?[ \t]*/, "", rest)
  if (!match(rest, /^[^ \t\n;&|<>()]+/)) return
  nh++; HD[nh] = substr(rest, 1, RLENGTH); gsub(/["'\\]/, "", HD[nh])
}

# skip_heredocs: at the newline i, skip each queued body up to its delimiter line.
function skip_heredocs(   k, eol, line) {
  for (k = 1; k <= nh; k++)
    while (i < n) {
      eol = index(substr(s, i + 1), "\n")
      line = eol ? substr(s, i + 1, eol - 1) : substr(s, i + 1)
      i = eol ? i + eol : n
      if (HS[k]) sub(/^\t+/, "", line)
      if (line == HD[k]) break
    }
  nh = 0
}

function redirect() {
  if (word ~ /^[0-9]+$/) { word = ""; inword = 0 } else end_word()
  while (substr(s, i + 1, 1) ~ /[<>&]/) i++
  skip = 1
}

BEGIN {
  # Words that may stand before the command word, with the option letters whose argument is the next word.
  split("do= then= else= elif= if= while= until= != {= time= builtin= command= exec=a nohup= setsid= " \
        "env=uCS sudo=ughpCDrtU nice=n ionice=cnp stdbuf=ioe timeout=sk xargs=adEILnPs", list, " ")
  for (k in list) { split(list[k], pair, "="); PREFIX[pair[1]] = pair[2] }

  s = ENVIRON["HOOK_COMMAND"]; n = length(s); cur = list_cur = ENVIRON["HOOK_CWD"]
  for (i = 1; i <= n; i++) {
    c = substr(s, i, 1)
    if (q == "'") { if (c == "'") q = ""; else word = word c; continue }
    if (q == "\"") {
      if (c == "\\" && i < n) { word = word substr(s, ++i, 1); continue }
      if (c == "\"") { q = ""; continue }
      if (c == "$" && substr(s, i + 1, 1) == "(") { i++; enter("\"$("); continue }
      if (c == "`") { enter("\"`"); continue }
      if (c == "$") dyn = 1
      word = word c; continue
    }
    if (c == "\\") { if (substr(s, i + 1, 1) != "\n") { word = word substr(s, i + 1, 1); inword = 1 } i++; continue }
    if (c == "'" || c == "\"") { q = c; inword = 1; continue }
    if (c == "$" && substr(s, i + 1, 1) == "(") { i++; enter("$("); continue }
    if (c == "`") { if (depth && KIND[depth] ~ /`$/) leave(); else enter("`"); continue }
    if (c == "(") { enter("("); continue }
    if (c == ")") { if (depth && KIND[depth] ~ /\($/) leave(); else end_segment(";"); continue }
    if (c == " " || c == "\t") { end_word(); continue }
    if (c == "\n") { end_segment(";"); skip_heredocs(); continue }
    if (c == ";") { end_segment(";"); continue }
    if (c == "&" && substr(s, i + 1, 1) == ">") { i++; redirect(); continue }
    if (c == "&") { if (substr(s, i + 1, 1) == "&") { i++; end_segment("&&") } else end_segment("&"); continue }
    if (c == "|") { if (substr(s, i + 1, 1) == "|") { i++; end_segment("||") } else { if (substr(s, i + 1, 1) == "&") i++; end_segment("|") } continue }
    if (c == "<" && substr(s, i, 2) == "<<" && substr(s, i, 3) != "<<<") queue_heredoc()
    if (c == ">" || c == "<") { redirect(); continue }
    if (c == "#" && !inword) { while (i < n && substr(s, i + 1, 1) != "\n") i++; continue }
    if (c == "$") dyn = 1
    word = word c; inword = 1
  }
  while (depth > 0) leave()
  end_segment(";")
}

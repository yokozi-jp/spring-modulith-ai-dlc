#!/usr/bin/env bash
# test.sh: runs check.sh, mutants.py, and sync-check.sh on the counter fixture and scratch repositories, and checks the exit codes and output lines.
# Run: bash tooling/formal-verify/test.sh (task formal-verify-test runs it). TLC comes as check.sh fetches it, and Java from JAVA_HOME or PATH.

set -u

dir="$(cd "$(dirname "$0")" && pwd)"
# 一時のリポジトリへの git を、本物のリポジトリと利用者の git の設定から切り離す（task lint-scratch-git が source の位置を検査する）。
. "$dir/../scratch-git/scratch-git.sh" || exit 1
fixture="$dir/fixtures/counter"
runs="${XDG_CACHE_HOME:-$HOME/.cache}/formal-verify-tla/runs"
tmp="$(mktemp -d)"
out="$tmp/out"
trap 'rm -rf "$tmp"' EXIT
failures=0

# expect <label> <exit code> <output line fragment>... -- <command>...
expect() {
  local label="$1" want="$2" code fragment
  shift 2
  local fragments=()
  while [ "$1" != "--" ]; do fragments+=("$1"); shift; done
  shift
  "$@" >"$out" 2>&1
  code=$?
  for fragment in "${fragments[@]}"; do
    if [ "$code" != "$want" ] || ! grep -qF -- "$fragment" "$out"; then
      echo "FAIL: $label (exit $code, want $want; fragment '$fragment')"
      sed 's/^/    /' "$out"
      failures=$((failures + 1))
      return
    fi
  done
}

kept_runs() { find "$runs" -maxdepth 1 -name "$1.*" 2>/dev/null | wc -l; }

before="$(kept_runs holds)"
expect "check.sh passes when every cfg gives its expected result" 0 \
  "OK   breaks: BelowThree (expected)" "OK   holds: pass (expected)" "OK   reaches: pass (expected)" -- \
  "$dir/check.sh" "$fixture"
[ "$(kept_runs holds)" = "$before" ] || { echo "FAIL: check.sh kept the TLC output of a run that gave its expected result"; failures=$((failures + 1)); }

cp -r "$fixture" "$tmp/counter"
sed -i '1s/.*/\\* expect: pass/' "$tmp/counter/model/breaks.cfg"
expect "check.sh fails when TLC reports a violation the cfg does not expect" 1 \
  "FAIL breaks: got BelowThree, expected pass. TLC output: " -- \
  "$dir/check.sh" "$tmp/counter" breaks
kept="$(grep -oP 'TLC output: \K\S+' "$out")"
if [ -f "$kept" ]; then rm -rf "$(dirname "$kept")"; else echo "FAIL: check.sh did not keep the TLC output of a failed run"; failures=$((failures + 1)); fi

# holds.cfg with its INVARIANTS removed: TLC alone would report "No error has been found".
sed -i '/^INVARIANTS/,$d' "$tmp/counter/model/holds.cfg"
expect "check.sh fails when a cfg that expects pass lists no invariant or property" 1 \
  "FAIL holds: $tmp/counter/model/holds.cfg expects pass but lists no INVARIANT or PROPERTY" -- \
  "$dir/check.sh" "$tmp/counter" holds

# 検査する名前の塊が二つ：mutants.py はどちらを変異の名前に置き換えるか決められない。
cp -r "$fixture" "$tmp/two-blocks"
printf 'INVARIANT\n  AtMostLimit\n' >>"$tmp/two-blocks/model/holds.cfg"
expect "check.sh fails when a cfg that expects pass lists its checks under more than one keyword" 1 \
  "FAIL holds: $tmp/two-blocks/model/holds.cfg expects pass but lists its checks under 2 INVARIANT or PROPERTY keywords" -- \
  "$dir/check.sh" "$tmp/two-blocks" holds

# 名前をキーワードと同じ行に書き、次のキーワードを続ける：check.sh と同じく mutants.py も読み、次のキーワードを残す。
cp -r "$fixture" "$tmp/one-line"
rm "$tmp/one-line/model/reaches.cfg"
sed -i '/^CHECK_DEADLOCK/,$d' "$tmp/one-line/model/holds.cfg"
printf 'INVARIANT AtMostLimit BelowThree\nCHECK_DEADLOCK FALSE\n' >>"$tmp/one-line/model/holds.cfg"
sed -i '/^name = "vacuous"/,$d' "$tmp/one-line/model/mutants.toml"
sed -i '$d' "$tmp/one-line/model/mutants.toml"
expect "check.sh passes a cfg that lists the names on the keyword line" 0 \
  "OK   holds: pass (expected)" -- \
  "$dir/check.sh" "$tmp/one-line" holds
expect "mutants.py replaces the names on the keyword line, up to the next keyword" 0 \
  "control  off-by-one: the unmutated model passes holds with AtMostLimit" \
  "caught   off-by-one -> AtMostLimit on holds" -- \
  "$dir/mutants.py" "$tmp/one-line"
grep -oP 'TLC output: \K\S+' "$out" | xargs -r -n 1 dirname | xargs -r rm -rf

expect "mutants.py catches a real mutant and a broken property, and rejects a vacuous one" 1 \
  "control  off-by-one: the unmutated model passes holds with AtMostLimit" \
  "caught   off-by-one -> AtMostLimit on holds: the guard lets the counter pass Limit" \
  "VACUOUS  vacuous: the unmutated model does not pass holds (Limit = 3) with BelowThree" \
  "caught   stops-early -> ReachesLimit on reaches: the guard stops the counter one short of Limit" -- \
  "$dir/mutants.py" "$fixture"
grep -oP 'TLC output: \K\S+' "$out" | xargs -r -n 1 dirname | xargs -r rm -rf

# A pass cfg that no mutant uses: its pass has never been shown to fail.
cp -r "$fixture" "$tmp/untested"
cp "$tmp/untested/model/holds.cfg" "$tmp/untested/model/unused.cfg"
expect "mutants.py fails when no mutant uses a cfg that expects pass" 1 \
  "UNTESTED unused: no mutant has config = \"unused\"" -- \
  "$dir/mutants.py" "$tmp/untested"
grep -oP 'TLC output: \K\S+' "$out" | xargs -r -n 1 dirname | xargs -r rm -rf

# mutants.toml が [[mutant]] を 1 つも持たないとき、KeyError ではなく、すべての pass の cfg を UNTESTED にして失敗する。
cp -r "$fixture" "$tmp/nomutants"
printf '# no mutants yet\n' >"$tmp/nomutants/model/mutants.toml"
expect "mutants.py fails cleanly when mutants.toml has no mutant" 1 \
  "UNTESTED holds: no mutant has config = \"holds\"" -- \
  "$dir/mutants.py" "$tmp/nomutants"
grep -oP 'TLC output: \K\S+' "$out" | xargs -r -n 1 dirname | xargs -r rm -rf

# sync-check.sh: 一時のリポジトリで、同期コミットの 4 つの場合と、モデルが写す内容の変化を確かめる。
repo="$tmp/sync-repo"
mkdir -p "$repo/skill" "$repo/code/dir"
gitc() { git -C "$repo" "$@"; }
sync_check() { bash -c "cd '$repo' && '$dir/sync-check.sh' skill"; }
gitc init -q
gitc commit -q --allow-empty -m first
first="$(gitc rev-parse HEAD)"
gitc commit -q --allow-empty -m second
printf '同期コミット：`%s`（main）\n' "$first" >"$repo/skill/SKILL.md"
printf 'a\n' >"$repo/code/Thing.java"
printf 'b\n' >"$repo/code/dir/One.java"
printf 'spring:\n  task:\n    # pool\n    execution:\n      pool: 1\n  other: x\n' >"$repo/app.yaml"
printf "version = '1.0'\nset('libVersion', \"2.0\")\n" >"$repo/build.gradle"
printf '# comment\n- code/Thing.java\n- code/dir\n- app.yaml spring.task\n- build.gradle libVersion\n' >"$repo/skill/covered-files.txt"
# ディレクトリの内容は、git が追跡するファイルから取る。
gitc add code/dir
expect "sync-check.sh fails and prints each line to write when the covered content has no recorded hash" 1 \
  "CHANGED code/Thing.java" "CHANGED code/dir" "CHANGED app.yaml [spring.task]" "CHANGED build.gradle [libVersion]" -- \
  sync_check
# 出力の行を covered-files.txt に写す。エージェントが差分を読んだ後にする操作と同じである。
{ echo '# comment'; sed -n '/^確かめたら/,$s/^  //p' "$out"; } >"$repo/skill/covered.new"
mv "$repo/skill/covered.new" "$repo/skill/covered-files.txt"
expect "sync-check.sh passes when the sync commit is an ancestor of HEAD and the covered content is unchanged" 0 \
  "OK   skill/SKILL.md: 同期コミット $first" -- \
  sync_check
printf "version = '1.1'\nset('libVersion', \"2.0\")\n" >"$repo/build.gradle"
printf 'spring:\n  task:\n    # the pool size\n    execution:\n      pool: 1\n  other: y\n' >"$repo/app.yaml"
expect "sync-check.sh ignores lines outside a selector and comment lines in a YAML block" 0 \
  "OK   skill/SKILL.md" -- \
  sync_check
# 追跡していないファイル（手元の書き出しなど）は、ディレクトリの内容に入れない。CI の checkout には無いためである。
printf 'scratch\n' >"$repo/code/dir/Scratch.java"
expect "sync-check.sh ignores an untracked file in a covered directory" 0 \
  "OK   skill/SKILL.md" -- \
  sync_check
# 最後の行に改行がなくても、その行を読む。読み飛ばすと、ハッシュが違っても OK になる。
cp "$repo/skill/covered-files.txt" "$repo/skill/covered.ok"
printf -- '- code/Thing.java' >>"$repo/skill/covered-files.txt"
expect "sync-check.sh reads a last line without a newline" 1 \
  "CHANGED code/Thing.java" -- \
  sync_check
mv "$repo/skill/covered.ok" "$repo/skill/covered-files.txt"
printf 'a2\n' >"$repo/code/Thing.java"
printf 'c\n' >"$repo/code/dir/Two.java"
gitc add code/dir/Two.java
printf 'spring:\n  task:\n    execution:\n      pool: 2\n  other: y\n' >"$repo/app.yaml"
printf "version = '1.1'\nset('libVersion', \"2.1\")\n" >"$repo/build.gradle"
expect "sync-check.sh fails with the changed entries and the command to read them" 1 \
  "CHANGED code/Thing.java" "CHANGED code/dir" "CHANGED app.yaml [spring.task]" "CHANGED build.gradle [libVersion]" \
  "  git diff $first -- app.yaml build.gradle code/Thing.java code/dir" -- \
  sync_check
cp "$repo/skill/covered-files.txt" "$repo/skill/covered.ok"
printf -- '- app.yaml spring.nope\n' >>"$repo/skill/covered-files.txt"
expect "sync-check.sh fails when a selector selects nothing" 1 \
  "app.yaml [spring.nope] が何も選ばない" -- \
  sync_check
printf -- '- code/Gone.java\n' >"$repo/skill/covered-files.txt"
expect "sync-check.sh fails when a covered path does not exist" 1 \
  "code/Gone.java がない" -- \
  sync_check
printf '# comment\n' >"$repo/skill/covered-files.txt"
expect "sync-check.sh fails when covered-files.txt lists nothing" 1 \
  "covered-files.txt に行がない" -- \
  sync_check
mv "$repo/skill/covered.ok" "$repo/skill/covered-files.txt"
# 後の同期コミットの検査は空のコミットで枝を作るので、索引を空に戻す。
gitc rm -rq --cached code/dir

printf '同期コミット：`%s`（main）\n' "0000000000000000000000000000000000000001" >"$repo/skill/SKILL.md"
expect "sync-check.sh fails when the sync commit does not resolve" 1 \
  "squash merge で消えた可能性がある" -- \
  sync_check
gitc checkout -q -b side "$first"
gitc commit -q --allow-empty -m side
side="$(gitc rev-parse HEAD)"
gitc checkout -q -
printf '同期コミット：`%s`（side）\n' "$side" >"$repo/skill/SKILL.md"
expect "sync-check.sh fails when the sync commit is not an ancestor of HEAD" 1 \
  "HEAD の祖先ではない" -- \
  sync_check
printf 'なし\n' >"$repo/skill/SKILL.md"
expect "sync-check.sh fails when SKILL.md has no sync commit line" 1 \
  "同期コミット" -- \
  sync_check

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"

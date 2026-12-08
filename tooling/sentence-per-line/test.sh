#!/usr/bin/env bash
# test.sh: check.sh が、文をつないだ行で失敗し、一文ごとの行、コードブロック、表では通ることを確かめる。
# 失敗の例は、ADR-129 の Context に実際に入った行（#755）である。
# Run: bash tooling/sentence-per-line/test.sh (task okf-check が実行する)

set -u

dir="$(dirname "$0")"
# 一時のリポジトリへの git を、本物のリポジトリと利用者の git の設定から切り離す（task lint-scratch-git が source の位置を検査する）。
. "$dir/../scratch-git/scratch-git.sh" || exit 1
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

# expect <説明> <終了コード> <Markdown の本文>
expect() {
  rm -f "$tmp"/*.md
  printf '%s\n' "$3" >"$tmp/doc.md"
  bash "$dir/check.sh" "$tmp" >/dev/null 2>&1
  code=$?
  if [ "$code" != "$2" ]; then
    echo "FAIL: $1 (exit $code, want $2)"
    failures=$((failures + 1))
  fi
}

expect "joined sentences fail" 1 '同じイベントは、定期の再投入と手での再投入で 2 回以上届く。 古い出版を `FAILED` に戻す処理が処理中の出版を戻すと、同じイベントが同時に 2 回届くこともある。'
expect "joined sentences in a list item fail" 1 '- 一つ目の文。 二つ目の文。'
expect "one sentence per line passes" 0 '一つ目の文。
二つ目の文。'
expect "a code block passes" 0 '```java
/** 集約の状態。下書きで作り、確定、完了の順に進む。 */
```'
expect "a table row passes" 0 '| 列 | 値。 続き |'
expect "a trailing space passes" 0 '文。 '
expect "text after a closed code block fails" 1 '```
a。 b
```
一つ目の文。 二つ目の文。'
expect "a tilde fence holding a backtick line passes, and a joined line after it fails" 1 '~~~
```
a。 b
~~~
一つ目の文。 二つ目の文。'
expect "an indented fence in a list item closes, and a joined line after it fails" 1 '- 項目

  ```text
  a。 b
  ```

一つ目の文。 二つ目の文。'
bash "$dir/check.sh" "$tmp/missing" >/dev/null 2>&1 && { echo "FAIL: a missing directory passes"; failures=$((failures + 1)); }

# check-added.sh：この branch が足した行だけを見る。main に既存の違反の行があっても、触らなければ通る。
g() { git -C "$repo" "$@"; }
repo="$tmp/repo"
mkdir -p "$repo/docs"
git init -q -b main "$repo"
printf '%s\n' '---' 'description: フロントマターは、文を続けて書いてよい。この行は対象にしない。' '---' '' '既存の一文目。既存の二文目。' >"$repo/docs/a.md"
mkdir -p "$repo/docs/sub"
printf '%s\n' '入れ子のファイルの一文。' >"$repo/docs/sub/n.md"
g add -A
g commit -q -m base

run_added() { SENTENCE_BASE=main bash "$dir/check-added.sh" "$repo" >/dev/null 2>&1; }

# expect_added <説明> <終了コード> <docs/a.md の末尾へ足す本文>。毎回 main から branch を作り直す。
expect_added() {
  g checkout -q -f -B work main
  g clean -fdq
  printf '%s\n' "$3" >>"$repo/docs/a.md"
  g add -A
  g commit -q -m change
  run_added
  code=$?
  if [ "$code" != "$2" ]; then
    echo "FAIL: $1 (exit $code, want $2)"
    failures=$((failures + 1))
  fi
}

# expect_changed <説明> <終了コード> <作業ツリーを変えるコマンド>。変えた状態を commit せずに検査する。
expect_changed() {
  g checkout -q -f -B work main
  g clean -fdq
  (cd "$repo" && eval "$3")
  run_added
  code=$?
  if [ "$code" != "$2" ]; then
    echo "FAIL: $1 (exit $code, want $2)"
    failures=$((failures + 1))
  fi
  g clean -fdq
}

expect_added "an untouched joined line in main passes" 0 '一文だけの行。'
# 実際に review で見つかった形（#875、#877）。
expect_added "joined sentences added by the branch fail" 1 '配信の約束は、Vite、Node.js、ブラウザのAPIに依存しない。`tsconfig.json`は`lib`から`DOM`を外す。'
expect_added "joined sentences followed by kana fail" 1 '一文目です。そして二文目です。'
expect_added "joined sentences followed by a bracket quote fail" 1 '一文目です。「二文目」です。'
expect_added "a joined list item added by the branch fails" 1 '- `infrastructure/` は CloudFront の定義である。`@frontend/delivery` だけを読む。'
expect_added "a sentence ending in a closing bracket passes" 0 '「一文目です。」と書く（ここまでで一文。）'
expect_added "a bold sentence passes" 0 '**一文だけを太字にする。**'
expect_added "a required checklist annotation passes" 0 '- 規則の一文。［Oxlint で検査：no-example］'
expect_added "a full stop inside inline code passes" 0 '`。`は句点を表す。'
expect_added "joined sentences in a code block pass" 0 '```java
/** 集約の状態。下書きで作る。 */
```'
expect_added "joined sentences in a table row pass" 0 '| 列 | 一文目。二文目。 |'

# 新しいファイル、改名、フロントマター、既存の行の書き換え。
expect_changed "an untracked file with joined sentences fails" 1 "printf '%s\n' '新しい一文目。新しい二文目。' >docs/new.md"
expect_changed "a new nested file keeps its front matter" 0 "mkdir -p docs/sub && printf '%s\n' '---' 'description: 一文目。二文目。' '---' '一文だけ。' >docs/sub/new.md"
expect_changed "an edited front matter line passes" 0 "sed -i 's/この行は対象にしない。/この行も対象にしない。/' docs/a.md"
expect_changed "a joined line added to a nested tracked file fails" 1 "printf '%s\\n' '追加の一文目。追加の二文目。' >>docs/sub/n.md"
expect_changed "a rewritten joined line fails" 1 "sed -i 's/既存の二文目。/既存の二文目を直した。/' docs/a.md"
expect_changed "a renamed file with an added joined line fails" 1 "git mv docs/a.md docs/b.md && printf '%s\n' '追加の一文目。追加の二文目。' >>docs/b.md"
expect_changed "a pure rename passes" 0 "git mv docs/a.md docs/b.md"
expect_changed "a leading horizontal rule is not front matter" 1 "printf '%s\n' '---' '水平線の後の一文目。二文目。' >docs/rule.md"

# main が進み、その行に違反がある。branch へ main を merge する途中（commit 前）で、main から入る行を、足した行にしない。
g checkout -q -f -B main-ahead main
printf '%s\n' 'main が足した一文目。main が足した二文目。' >>"$repo/docs/a.md"
g commit -q -am "main moves"
g checkout -q -f -B work main
printf '%s\n' '枝が足した一文だけの行。' >"$repo/docs/work.md"
g add -A
g commit -q -m "work"
g branch -q -f main main-ahead
g merge -q --no-commit --no-ff main >/dev/null 2>&1
run_added || { echo "FAIL: lines merged in from main are counted as added"; failures=$((failures + 1)); }
printf '%s\n' '枝が足した一文目。枝が足した二文目。' >>"$repo/docs/work.md"
run_added && { echo "FAIL: a joined line added during a merge passes"; failures=$((failures + 1)); }
g merge --abort 2>/dev/null
g checkout -q -f -B work main

# 比べる起点が無ければ、通さず失敗にする。
SENTENCE_BASE=no-such-ref bash "$dir/check-added.sh" "$repo" >/dev/null 2>&1 && { echo "FAIL: a missing base passes"; failures=$((failures + 1)); }

exit $((failures > 0))

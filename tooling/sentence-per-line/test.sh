#!/usr/bin/env bash
# test.sh: check.sh が、文をつないだ行で失敗し、一文ごとの行、コードブロック、表では通ることを確かめる。
# 失敗の例は、ADR-129 の Context に実際に入った行（#755）である。
# Run: bash tooling/sentence-per-line/test.sh (task okf-check が実行する)

set -u

dir="$(dirname "$0")"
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
/** 注文の状態。受付で作り、確定、出荷の順に進む。 */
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
exit $((failures > 0))

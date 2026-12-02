#!/usr/bin/env bash
# check.sh: docs の地の文で、句点の後に空白を挟んで次の文を同じ行に続けた行を探す。
# 一文ごとに改行する規約（docs/writing/japanese-tech-writing.md の「整形」）を、iwe create などが文をつないだときに止める。
# コードブロックと表の行は対象にしない。
# Run: bash tooling/sentence-per-line/check.sh [docs のディレクトリ] (task okf-check が実行する)

set -uo pipefail

root="$(cd "$(dirname "$0")/../.." && pwd)"
dir="${1:-$root/docs}"
if [ ! -d "$dir" ]; then
  echo "✗ ディレクトリが無い: $dir" >&2
  exit 1
fi

found="$(
  find "$dir" -name '*.md' -print0 | sort -z | xargs -0 -r awk '
    FNR == 1 { fence = "" }
    match($0, /^[[:space:]]*(```|~~~)/) {
      marker = substr($0, RLENGTH - 2, 3)
      if (fence == "") fence = marker
      else if (fence == marker) fence = ""
      next
    }
    fence || /^[[:space:]]*\|/ { next }
    /。 +[^[:space:]]/ { print FILENAME ":" FNR }
  '
)"
if [ -n "$found" ]; then
  echo "✗ 次の行は、句点の後に空白を挟んで次の文を続けている。一文ごとに改行する（docs/writing/japanese-tech-writing.md の「整形」）。" >&2
  echo "  箇条書きの中なら、続く文を項目の本文の位置まで字下げして次の行に書く。" >&2
  printf '%s\n' "$found" | sed "s|^$root/||; s/^/  /" >&2
  exit 1
fi

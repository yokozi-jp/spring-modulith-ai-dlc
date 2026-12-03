#!/usr/bin/env bash
# check-added.sh: docs の地の文で、句点の直後に空白なしで次の文を続けた行を、この branch が足した行に限って探す。
# 一文ごとに改行する規約（docs/writing/japanese-tech-writing.md の「整形」）を破る同じ形の行が、既存の docs に多数あり、すべてを一度には直せない。
# そのため、既存の行は見ず、増やすことだけを止める（check.sh は、空白を挟んだ形を docs の全体で止める）。
# コードブロック、表の行、フロントマター、インラインコードの中は対象にしない。
# 比べる起点は、環境変数 SENTENCE_BASE、DOCS_DIFF_BASE、origin/main の順に決め、HEAD との merge-base を取る（merge の途中は、merge する側との merge-base が新しければ、それを使う）。
# 起点を取れないときは、通さず失敗にする。起点を取れないまま通ると、何も見ない検査になる。
# awk は mawk でも動くよう、複数バイトの文字を [...] に並べず、閉じの記号を取り除いてから探す。
# Run: bash tooling/sentence-per-line/check-added.sh [リポジトリのディレクトリ] (task okf-check が実行する)

set -uo pipefail

repo="${1:-$(cd "$(dirname "$0")/../.." && pwd)}"
base="${SENTENCE_BASE:-${DOCS_DIFF_BASE:-origin/main}}"
cd "$repo" || exit 1

if ! merge_base="$(git merge-base "$base" HEAD 2>/dev/null)"; then
  echo "✗ 比べる起点 $base を取れない。git fetch origin main を実行してから、やり直す（別の起点は SENTENCE_BASE で渡す）。" >&2
  exit 1
fi
# merge の途中（commit 前）は、HEAD が merge する前のままである。merge で入る側の履歴の行を、足した行にしないよう、より新しい起点を使う。
if merging="$(git rev-parse -q --verify MERGE_HEAD)" && merging_base="$(git merge-base "$base" "$merging" 2>/dev/null)" &&
  git merge-base --is-ancestor "$merge_base" "$merging_base"; then
  merge_base="$merging_base"
fi

# 起点から足した行を「ファイル<TAB>行番号」で出す。改名は新しい path で読む。
diff_lines="$(
  git -c core.quotePath=false diff -U0 --no-color --no-ext-diff -M "$merge_base" -- 'docs/*.md' |
    awk '
      /^\+\+\+ / { file = ($2 == "/dev/null") ? "" : substr($0, 7); sub(/\t.*/, "", file); next }
      /^@@/ && file != "" {
        split($3, range, ",")
        start = substr(range[1], 2) + 0
        count = (range[2] == "" ? 1 : range[2] + 0)
        for (i = 0; i < count; i++) print file "\t" (start + i)
      }
    '
)"
# まだ追跡していない新しいファイルは、全体を足した行とみなす。
untracked="$(git -c core.quotePath=false ls-files --others --exclude-standard -- 'docs/*.md')"

files="$({ printf '%s\n' "$diff_lines" | cut -f1; printf '%s\n' "$untracked"; } | sed '/^$/d' | sort -u)"

found=""
while IFS= read -r file; do
  [ -n "$file" ] || continue
  [ -f "$file" ] || continue
  if printf '%s\n' "$untracked" | grep -qxF -- "$file"; then
    added="all"
  else
    added="$(printf '%s\n' "$diff_lines" | awk -F'\t' -v file="$file" '$1 == file { print $2 }' | paste -sd, -)"
  fi
  found+="$(
    awk -v added="$added" -v file="$file" '
      BEGIN {
        every = (added == "all")
        count = split(added, numbers, ",")
        for (i = 1; i <= count; i++) isAdded[numbers[i]] = 1
      }
      # 1 回目は、先頭の --- が閉じる行（フロントマターの終わり）を探す。閉じなければ、先頭の --- は水平線である。
      NR == FNR {
        if (FNR == 1 && /^---[[:space:]]*$/) opened = 1
        else if (opened && !frontEnd && /^---[[:space:]]*$/) frontEnd = FNR
        next
      }
      FNR <= frontEnd { next }
      match($0, /^[[:space:]]*(```|~~~)/) {
        marker = substr($0, RLENGTH - 2, 3)
        if (fence == "") fence = marker
        else if (fence == marker) fence = ""
        next
      }
      fence || /^[[:space:]]*\|/ { next }
      (every || (FNR in isAdded)) {
        text = $0
        gsub(/`[^`]*`/, "`x`", text)
        gsub(/。(」|』|）|\)|】|［|］|\*|”|’|_|~|<)/, "", text)
        if (text ~ /。[^[:space:]]/) print file ":" FNR
      }
    ' "$file" "$file"
  )"$'\n'
done <<<"$files"

found="$(printf '%s' "$found" | sed '/^$/d')"
if [ -n "$found" ]; then
  echo "✗ この branch が足した次の行は、句点の直後に次の文を続けている。一文ごとに改行する（docs/writing/japanese-tech-writing.md の「整形」）。" >&2
  echo "  箇条書きの中なら、続く文を項目の本文の位置まで字下げして次の行に書く。" >&2
  printf '%s\n' "$found" | sed 's/^/  /' >&2
  exit 1
fi

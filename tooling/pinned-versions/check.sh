#!/usr/bin/env bash
# 同じ道具やイメージの版を手で書いた場所（pins.tsv）が、組ごとに同じ値を指すことを確かめる。
# 使い方: tooling/pinned-versions/check.sh [pins.tsv] [リポジトリの根]（リポジトリのどこから実行してもよい）
# 片方だけ版を上げても、どの検査も落ちずに、手元と CI で別の版が動くためである（#501、#516）。
# ponytail: 1行ずつ照合し、前後の行（uses: pnpm/action-setup など）は見ない。別の道具の行が一致すると版の食い違いで落ちるので、正規表現を狭めるか、前の行も見るようにする。
set -euo pipefail

dir="$(cd "$(dirname "$0")" && pwd)"
pins="${1:-$dir/pins.tsv}"
root="${2:-$dir/../..}"
status=0
groups=()
declare -A rows=() found=()

fail() {
  echo "FAIL $*" >&2
  status=1
}

n=0
while IFS= read -r line || [ -n "$line" ]; do
  n=$((n + 1))
  case "$line" in '' | '#'*) continue ;; esac
  IFS=$'\t' read -r group file re extra <<<"$line"
  if [ -z "$re" ] || [ -n "$extra" ]; then
    fail "pins.tsv の $n 行目が「組<TAB>ファイル<TAB>正規表現」の形でない: $line"
    continue
  fi
  [ -n "${rows[$group]:-}" ] || groups+=("$group")
  rows[$group]=$((${rows[$group]:-0} + 1))
  if [ ! -f "$root/$file" ]; then
    fail "組 $group の $file が無い。ファイルを移したなら pins.tsv のパスを直し、版を書かなくなったなら行を消す"
    continue
  fi
  hits=0
  while IFS= read -r text || [ -n "$text" ]; do
    [[ $text =~ $re ]] || continue
    if [ "${#BASH_REMATCH[@]}" -ne 2 ] || [ -z "${BASH_REMATCH[1]}" ]; then
      fail "組 $group の $file の正規表現 $re は、版を取り出す capture group を1つだけ持つようにする"
      continue 2
    fi
    hits=$((hits + 1))
    found[$group]+="    $file: ${BASH_REMATCH[1]}"$'\n'
  done <"$root/$file"
  if [ "$hits" -eq 0 ]; then
    fail "組 $group の $file に、正規表現 $re に一致する行が無い。版の書き方を変えたなら pins.tsv の正規表現を直す"
  fi
done <"$pins"

if [ "${#groups[@]}" -eq 0 ]; then
  fail "pins.tsv に組の行が無い。検査する場所を書く"
fi

for group in "${groups[@]}"; do
  if [ "${rows[$group]}" -lt 2 ]; then
    fail "組 $group の行が pins.tsv に1つしかない。同じ版を書いた別の場所の行を足すか、組の名前の誤りを直す"
    continue
  fi
  [ -n "${found[$group]:-}" ] || continue
  values="$(printf '%s' "${found[$group]}" | sed 's/^.*: //' | sort -u | wc -l)"
  if [ "$values" -ne 1 ]; then
    fail "組 $group の版が食い違う。次のすべての場所を同じ版にそろえる"
    printf '%s' "${found[$group]}" | sort -u >&2
  fi
done

if [ "$status" -eq 0 ]; then
  echo "OK   pinned-versions: ${#groups[@]} 組の版は、組ごとにすべての場所で一致している"
fi
exit "$status"

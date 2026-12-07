#!/usr/bin/env bash
# 同じ道具やイメージの版を手で書いた場所（pins.tsv）が、組ごとに同じ値を指すことを確かめる。
# 使い方: tooling/pinned-versions/check.sh [pins.tsv] [リポジトリの根]（リポジトリのどこから実行してもよい）
# 片方だけ版を上げても、どの検査も落ちずに、手元と CI で別の版が動くためである（#501、#516）。
set -euo pipefail

dir="$(cd "$(dirname "$0")" && pwd)"
pins="${1:-$dir/pins.tsv}"
root="${2:-$dir/../..}"
status=0
groups=()
# 組ごとに、場所（ファイルと行）の数、版の値（改行区切り）、表示の行を持つ。seen は同じ場所を2度数えないためにある。
# broken は、行の誤りを出した組で、場所の数の誤りを重ねて出さないためにある。
declare -A count=() values=() places=() seen=() broken=()

fail() {
  echo "FAIL $*" >&2
  status=1
}

fail_row() {
  broken[$group]=1
  fail "$@"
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
  [ -n "${count[$group]+x}" ] || { groups+=("$group"); count[$group]=0; }
  rc=0
  [[ '' =~ $re ]] 2>/dev/null || rc=$?
  if [ "$rc" -eq 2 ]; then
    fail_row "組 $group の $file の正規表現 $re が不正。bash の ERE として読める形に直す"
    continue
  fi
  if [ ! -f "$root/$file" ]; then
    fail_row "組 $group の $file が無い。ファイルを移したなら pins.tsv のパスを直し、版を書かなくなったなら行を消す"
    continue
  fi
  hits=0 lineno=0
  while IFS= read -r text || [ -n "$text" ]; do
    lineno=$((lineno + 1))
    [[ $text =~ $re ]] || continue
    if [ "${#BASH_REMATCH[@]}" -ne 2 ] || [ -z "${BASH_REMATCH[1]}" ]; then
      fail_row "組 $group の $file の正規表現 $re は、版を取り出す capture group を1つだけ持つようにする"
      continue 2
    fi
    hits=$((hits + 1))
    key="$group"$'\t'"$file"$'\t'"$lineno"
    [ -z "${seen[$key]:-}" ] || continue
    seen[$key]=1
    count[$group]=$((${count[$group]} + 1))
    values[$group]+="${BASH_REMATCH[1]}"$'\n'
    places[$group]+="    $file:$lineno: ${BASH_REMATCH[1]}"$'\n'
  done <"$root/$file"
  if [ "$hits" -eq 0 ]; then
    fail_row "組 $group の $file に、正規表現 $re に一致する行が無い。版の書き方を変えたなら pins.tsv の正規表現を直す"
  fi
done <"$pins"

if [ "${#groups[@]}" -eq 0 ]; then
  fail "pins.tsv に組の行が無い。検査する場所を書く"
fi

for group in "${groups[@]}"; do
  if [ "${count[$group]}" -lt 2 ]; then
    [ -n "${broken[$group]:-}" ] || fail "組 $group で版を読めた場所が ${count[$group]} つしかない（同じ行は1つに数える）。同じ版を書いた別の場所の行を足すか、組の名前の誤りを直す"
    continue
  fi
  if [ "$(printf '%s' "${values[$group]}" | sort -u | wc -l)" -ne 1 ]; then
    fail "組 $group の版が食い違う。次のすべての場所を同じ版にそろえる"
    printf '%s' "${places[$group]}" >&2
  fi
done

if [ "$status" -eq 0 ]; then
  echo "OK   pinned-versions: ${#groups[@]} 組の版は、組ごとにすべての場所で一致している"
fi
exit "$status"

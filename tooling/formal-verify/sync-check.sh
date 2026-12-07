#!/usr/bin/env bash
# 検証スキルの同期を確かめる。手順は docs/agents/formal-verification.md の「同期コミットを進める」にある。
# 使い方: tooling/formal-verify/sync-check.sh <スキルのディレクトリ>（リポジトリのルートで実行する）
# 1. SKILL.md の「同期コミット」が、HEAD の祖先として解決できる。
#    squash merge の後は、Pull Request の中で書いた同期コミットが main に残らず、差分を読む git diff が bad revision で失敗するため。
# 2. covered-files.txt の各行のハッシュが、作業ツリーのその内容のハッシュと一致する。
#    一致しなければ、モデルが写すコードが、確かめた後に変わっている。
#    ハッシュは内容だけから決まるので、Pull Request の中で確かめた内容は、squash merge の後も一致する。
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "usage: $0 <skill-dir>" >&2
  exit 2
fi
skill="$1/SKILL.md"
covered="$1/covered-files.txt"
hash="$(sed -n 's/^同期コミット：`\([0-9a-f]*\)`.*/\1/p' "$skill" | head -1)"

if [ -z "$hash" ]; then
  echo "FAIL $skill に「同期コミット：\`<ハッシュ>\`」の行がない" >&2
  exit 1
fi
if ! git cat-file -e "$hash^{commit}" 2>/dev/null; then
  if [ "$(git rev-parse --is-shallow-repository)" = "true" ]; then
    echo "FAIL $skill の同期コミット $hash を解決できない。浅い clone のため、全履歴を取得する（actions/checkout の fetch-depth: 0）" >&2
  else
    echo "FAIL $skill の同期コミット $hash を解決できない。squash merge で消えた可能性がある。main のコミットでモデルがコードを写すと確かめ直し、同期コミットを進める" >&2
  fi
  exit 1
fi
if ! git merge-base --is-ancestor "$hash" HEAD; then
  echo "FAIL $skill の同期コミット $hash は HEAD の祖先ではない。今のブランチの履歴にあるコミットへ進める" >&2
  exit 1
fi
if [ ! -f "$covered" ]; then
  echo "FAIL $covered がない。モデルが写すファイルを「<ハッシュ> <パス> [<節>]」の行で書く" >&2
  exit 1
fi

# content <path> <selector>: the text of one covered-files.txt line, which the line's hash is taken of.
# A directory is the sorted list of the files git tracks under it with their SHA-256, because a CI checkout has only those.
# With a selector, a .yaml or .yml file gives the block at the dotted key path without comment and blank lines,
# and any other file the lines the extended regex matches.
content() {
  if [ -d "$1" ]; then
    git ls-files -z -- "$1" | LC_ALL=C sort -z | xargs -0 -r sha256sum
  elif [ -z "$2" ]; then
    cat "$1"
  elif [[ "$1" == *.yaml || "$1" == *.yml ]]; then
    awk -v want="$2" '
      /^[[:space:]]*(#|$)/ { next }
      {
        match($0, /^ */)
        while (depth > 0 && indent[depth] >= RLENGTH) depth--
        key = substr($0, RLENGTH + 1)
        sub(/:.*/, "", key)
        indent[++depth] = RLENGTH
        keys[depth] = key
        path = keys[1]
        for (i = 2; i <= depth; i++) path = path "." keys[i]
        if (path == want || index(path, want ".") == 1) print
      }' "$1"
  else
    grep -E -- "$2" "$1" || true
  fi
}

status=0
entries=0
changed=()
updated=()
# The || reads a last line that has no newline, which read alone would drop.
while read -r want path selector || [ -n "$want" ]; do
  case "$want" in '' | '#'*) continue ;; esac
  entries=$((entries + 1))
  label="$path${selector:+ [$selector]}"
  if [ ! -e "$path" ]; then
    echo "FAIL $covered: $path がない。移したなら行のパスを直し、消したならモデルが写すものを確かめ直す" >&2
    status=1
    continue
  fi
  text="$(content "$path" "$selector")"
  if [ -z "$text" ]; then
    echo "FAIL $covered: $label が何も選ばない。キーの名前か正規表現を直す" >&2
    status=1
    continue
  fi
  got="$(printf '%s\n' "$text" | sha256sum | cut -d' ' -f1)"
  if [ "$got" != "$want" ]; then
    changed+=("$label")
    updated+=("$got $path${selector:+ $selector}")
  fi
done <"$covered"

if [ "$entries" -eq 0 ]; then
  echo "FAIL $covered に行がない。モデルが写すファイルを「<ハッシュ> <パス> [<節>]」の行で書く" >&2
  exit 1
fi
if [ ${#changed[@]} -gt 0 ]; then
  echo "FAIL $covered: 同期コミット $hash で確かめた後に、モデルが写す内容が変わった" >&2
  printf '  CHANGED %s\n' "${changed[@]}" >&2
  echo "差分を読み、モデルが今のコードを写すかを確かめる（docs/agents/formal-verification.md の「同期コミットを進める」）:" >&2
  echo "  git diff $hash -- $(printf '%s\n' "${changed[@]}" | sed 's/ \[.*//' | LC_ALL=C sort -u | paste -sd ' ')" >&2
  echo "確かめたら、$covered の行を次にし、同期コミットを確かめたコミットへ進める:" >&2
  printf '  %s\n' "${updated[@]}" >&2
  exit 1
fi
[ "$status" -eq 0 ] || exit "$status"
echo "OK   $skill: 同期コミット $hash、$covered の内容は確かめた後に変わっていない"

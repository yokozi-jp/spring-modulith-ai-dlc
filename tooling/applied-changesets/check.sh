#!/usr/bin/env bash
# check.sh: origin/main との merge base にある Liquibase の changeset を、HEAD までに書き換え、消し、rename していれば失敗する。
# 新しい changeset の追加は止めない。理由と、上書きする手段を持たないことは docs/database/migrations.md にある。
# 例外は baseline-reset.tsv の一度だけの基準の作り直し（ADR-151）で、一覧が下の hash の中身のときだけ、merge base がその行の元の中身を持つ間だけ効く。
# 環境変数: CHANGESETS_DIFF_BASE（既定 origin/main）。比較の起点が無いときは理由を出して通す（task adr-check と同じ形）。
set -u
cd "$(git rev-parse --show-toplevel)" || exit 1

base="${CHANGESETS_DIFF_BASE:-origin/main}"
dir="backend/src/main/resources/db/changelog/changesets/"
reset_list="tooling/applied-changesets/baseline-reset.tsv"
# 一覧の中身の sha256。一覧に行を足すと上書きの手段になるので、merge base が一覧を持つかに関わらず、中身が違えば止める。
# 一覧を消すときは、この値と一覧を読む処理、test.sh の作り直しのケースも一緒に消す（ADR-151）。
reset_sha256=3a5af7ef025701bb1299ac0ef40365d08c82e912697d8087e4c315ffec39a386

merge_base="$(git merge-base "$base" HEAD 2>/dev/null)" || {
  echo "applied-changesets: 比較起点 $base との merge base を求められないためスキップします。" >&2
  exit 0
}

if git cat-file -e "HEAD:$reset_list" 2>/dev/null &&
  [ "$(git show "HEAD:$reset_list" | sha256sum | cut -d' ' -f1)" != "$reset_sha256" ]; then
  {
    echo "✗ $reset_list の中身が、check.sh で固定した中身と違います。"
    echo "  理由：この一覧は ADR-151 の一度だけの基準の作り直しの記録で、行を足すと適用した changeset の書き換えを通してしまう。"
    echo "  直し方：一覧の変更を戻し、変えたい内容は新しい changeset として足す。"
  } >&2
  exit 1
fi

# 一覧の行（パス<TAB>merge base での blob）のうち、merge base がまだその中身を持つ行だけが効く。
active=""
while IFS=$'\t' read -r path blob || [ -n "$path" ]; do
  case "$path" in '' | '#'*) continue ;; esac
  [ "$(git rev-parse -q --verify "$merge_base:$path" 2>/dev/null)" = "$blob" ] && active+="$path"$'\n'
done < <(git show "HEAD:$reset_list" 2>/dev/null)

changed="$(git -c core.quotepath=off diff --name-status --no-renames --diff-filter=MD "$merge_base" HEAD -- "$dir")"
rejected=""
reset=0
while IFS=$'\t' read -r status path; do
  [ -z "$status" ] && continue
  if printf '%s' "$active" | grep -qxF -- "$path"; then
    reset=$((reset + 1))
  else
    rejected+="$status	$path"$'\n'
  fi
done <<<"$changed"

# 効く行が指す changeset を変えていなければ、一覧が古いか誤っている。
unused=""
while IFS= read -r path; do
  [ -z "$path" ] && continue
  printf '%s\n' "$changed" | cut -f2 | grep -qxF -- "$path" || unused+="$path"$'\n'
done <<<"$active"

if [ -n "$unused" ]; then
  {
    echo "✗ $reset_list の行が指す changeset を変えていません。"
    printf '%s' "$unused" | sed 's/^/    /'
    echo "  直し方：変えない changeset の行を一覧から消す。"
  } >&2
  exit 1
fi

if [ -z "$rejected" ]; then
  if [ "$reset" -gt 0 ]; then
    echo "OK   applied-changesets: 適用した changeset は、$reset_list の $reset 件のほかは変わっていない（ADR-151）"
  else
    echo "OK   applied-changesets: 適用した changeset は変わっていない"
  fi
  exit 0
fi

{
  echo "✗ 適用した changeset を書き換えるか消しています（$base との merge base $merge_base から）。"
  printf '%s' "$rejected" | sed 's/^/    /'
  echo "  理由：適用した changeset の中身を変えると、適用済みの DB で Liquibase の checksum の検査が失敗して起動が止まる。"
  echo "  直し方：git checkout $merge_base -- <ファイル> で戻し、変えたい内容は新しい changeset として足す。"
  echo "  規約：docs/database/migrations.md"
} >&2
exit 1

#!/usr/bin/env bash
# check.sh: origin/main との merge base にある Liquibase の changeset を、HEAD までに書き換え、消し、rename していれば失敗する。
# 足した changeset の名前が merge base の最後の changeset より前に並ぶときも失敗する。
# 理由と、上書きする手段を持たないことは docs/database/migrations.md にある。
# 環境変数: CHANGESETS_DIFF_BASE（既定 origin/main。main への push の Backend CI は HEAD^）。比較の起点が無いときは理由を出して通す（task adr-check と同じ形）。
set -u
cd "$(git rev-parse --show-toplevel)" || exit 1

base="${CHANGESETS_DIFF_BASE:-origin/main}"
dir="backend/src/main/resources/db/changelog/changesets/"

merge_base="$(git merge-base "$base" HEAD 2>/dev/null)" || {
  echo "applied-changesets: 比較起点 $base との merge base を求められないためスキップします。" >&2
  exit 0
}

changed="$(git -c core.quotepath=off diff --name-status --no-renames --diff-filter=MD "$merge_base" HEAD -- "$dir")"
added="$(git -c core.quotepath=off diff --name-only --no-renames --diff-filter=A "$merge_base" HEAD -- "$dir")"
note=""

# ADR-151, #914 で消す（ここから）
# 一度だけの基準の作り直しは、reset_base（作り直す前の main）の changeset をすべて消すか書き換える。
# merge base での中身が reset_base と同じ changeset の変更だけを changed から外す。
# 作り直しが main に入ると merge base はその中身を持たないので、何も外さない。
reset_base=883edd43e8b42c274adb1aff221fdb1412812852
kept="$(while IFS=$'\t' read -r status path; do
  [ -n "$path" ] || continue
  [ "$(git rev-parse -q --verify "$merge_base:$path")" = "$(git rev-parse -q --verify "$reset_base:$path")" ] ||
    printf '%s\t%s\n' "$status" "$path"
done <<<"$changed")"
reset=$(($(grep -c . <<<"$changed") - $(grep -c . <<<"$kept")))
[ "$reset" -gt 0 ] && note="（ADR-151 の基準の作り直しの $reset 件を除く）"
changed="$kept"
# ADR-151, #914 で消す（ここまで）

fail=0

if [ -n "$changed" ]; then
  fail=1
  {
    echo "✗ 適用した changeset を書き換えるか消しています（$base との merge base $merge_base から）。"
    printf '%s\n' "$changed" | sed 's/^/    /'
    echo "  理由：適用した changeset の中身を変えると、適用済みの DB で Liquibase の checksum の検査が失敗して起動が止まる。"
    echo "  直し方：git checkout $merge_base -- <ファイル> で戻し、変えたい内容は新しい changeset として足す。"
    echo "  規約：docs/database/migrations.md"
  } >&2
fi

# 足した changeset は、merge base のどの changeset よりも後の名前にする。
latest="$(git -c core.quotepath=off ls-tree -r --name-only "$merge_base" -- "$dir" | LC_ALL=C sort | tail -n 1)"
early="$(printf '%s\n' "$added" | LC_ALL=C awk -v latest="$latest" '$0 != "" && ($0 "") < (latest "")')"

if [ -n "$early" ]; then
  fail=1
  {
    echo "✗ merge base の最後の changeset（${latest##*/}）より前に並ぶ名前の changeset を足しています（$base との merge base $merge_base から）。"
    printf '%s\n' "$early" | sed 's/^/    /'
    echo "  理由：includeAll はファイル名の順に適用するので、新しい DB はこの changeset を先に、適用済みの DB は後に適用し、2つの適用順が食い違う。"
    echo "  直し方：ファイル名の先頭の日時を、名前を付ける時点の UTC の日時（date -u +%Y%m%d%H%M%S）に付け直し、id もファイル名に合わせる。"
    echo "  規約：docs/database/migrations.md"
  } >&2
fi

[ "$fail" -eq 0 ] && echo "OK   applied-changesets: 適用した changeset は変わっていない$note"
exit "$fail"

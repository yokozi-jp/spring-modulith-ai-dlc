#!/usr/bin/env bash
# check.sh: origin/main との merge base にある Liquibase の changeset を、HEAD までに書き換え、消し、rename していれば失敗する。
# 適用した changeset は書き換えない（docs/database/migrations.md）。中身を変えると本番の checksum の検査で起動が止まり、
# コメントだけでも履歴が変わる。新しい changeset の追加は止めない。
# 環境変数: CHANGESETS_DIFF_BASE（既定 origin/main）。比較の起点が無いときは理由を出して通す（task adr-check と同じ形）。
set -u

base="${CHANGESETS_DIFF_BASE:-origin/main}"
dir="backend/src/main/resources/db/changelog/changesets/"

merge_base="$(git merge-base "$base" HEAD 2>/dev/null)" || {
  echo "applied-changesets: 比較起点 $base との merge base を求められないためスキップします。" >&2
  exit 0
}

changed="$(git -c core.quotepath=off diff --name-status --no-renames --diff-filter=MD "$merge_base" HEAD -- "$dir")"
if [ -z "$changed" ]; then
  echo "OK   applied-changesets: 適用した changeset は変わっていない"
  exit 0
fi

{
  echo "✗ 適用した changeset を書き換えるか消しています（$base との merge base $merge_base から）。"
  printf '%s\n' "$changed" | sed 's/^/    /'
  echo "  直し方：git checkout $merge_base -- <ファイル> で戻し、変えたい内容は新しい changeset として足す。"
  echo "  規約：docs/database/migrations.md"
} >&2
exit 1

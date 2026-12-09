#!/usr/bin/env bash
# test.sh: check.sh を一時のリポジトリで検査する。実行: task applied-changesets-test
set -u

dir="$(cd "$(dirname "$0")" && pwd)"
# 一時のリポジトリへの git を、本物のリポジトリと利用者の git の設定から切り離す（task lint-scratch-git が source の位置を検査する）。
. "$dir/../scratch-git/scratch-git.sh" || exit 1
tmp="$(mktemp -d)"
out="$tmp/out"
trap 'rm -rf "$tmp"' EXIT
failures=0
changesets="backend/src/main/resources/db/changelog/changesets"

# expect <label> <exit code> <output fragment> [実行するディレクトリ（リポジトリの根からの相対）]
# 実行するのは、check.sh の reset_base を一時のリポジトリの最初の commit に替えた写し（下の check）。
expect() {
  local label="$1" want="$2" fragment="$3" from="${4:-.}" code
  (cd "$tmp/repo/$from" && CHANGESETS_DIFF_BASE=main "$tmp/check.sh") >"$out" 2>&1
  code=$?
  if [ "$code" != "$want" ] || ! grep -qF -- "$fragment" "$out"; then
    echo "FAIL: $label (exit $code, want $want; fragment '$fragment')"
    sed 's/^/    /' "$out"
    failures=$((failures + 1))
  fi
}

reset_branch() {
  git -C "$tmp/repo" checkout -q main
  git -C "$tmp/repo" branch -q -D work 2>/dev/null
  git -C "$tmp/repo" checkout -q -b work
}

commit_all() {
  git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m "$1"
}

mkdir -p "$tmp/repo/$changesets"
git -C "$tmp/repo" init -q -b main
# 最初の commit は、一度だけの基準の作り直し（ADR-151）の前の main で、連番の名前の changeset を持つ。
legacy="$changesets/001-add-status.yaml"
printf '# 状態の列を足す。\nchanges: []\n' >"$tmp/repo/$legacy"
commit_all legacy
# 替え損ねると、作り直しの changeset の変更を通すケースが失敗する。
sed "s/^reset_base=.*/reset_base=$(git -C "$tmp/repo" rev-parse main)/" "$dir/check.sh" >"$tmp/check.sh"
chmod +x "$tmp/check.sh"

applied="$changesets/20261208000800-add-flag.yaml"
printf '# 印の列を足す。\nchanges: []\n' >"$tmp/repo/$applied"
commit_all applied

reset_branch
printf 'changes: []\n' >"$tmp/repo/$changesets/20261209000000-new.yaml"
commit_all add
expect "新しい changeset の追加は通す" 0 "OK   applied-changesets: 適用した changeset は変わっていない"

# PR #842 で実際にあった誤り：適用済みの changeset のコメントだけを書き換えた。
reset_branch
printf '# 記録の印の列を足す。\nchanges: []\n' >"$tmp/repo/$applied"
git -C "$tmp/repo" commit -q -am comment
expect "適用した changeset のコメントの書き換えを止める" 1 "M	$applied"
expect "サブディレクトリから実行しても止める" 1 "M	$applied" backend

reset_branch
git -C "$tmp/repo" rm -q "$applied" && git -C "$tmp/repo" commit -q -m delete
expect "適用した changeset の削除を止める" 1 "D	$applied"

reset_branch
git -C "$tmp/repo" mv "$applied" "$changesets/20261208000900-renamed.yaml" && git -C "$tmp/repo" commit -q -m rename
expect "適用した changeset の rename を止める" 1 "D	$applied"

# ADR-151, #914 で消す（ここから）
# 一度だけの基準の作り直し：merge base での中身が reset_base と同じ changeset の変更だけを通す。
reset_branch
git -C "$tmp/repo" rm -q "$legacy" && git -C "$tmp/repo" commit -q -m reset
expect "reset_base と同じ中身の changeset の削除は通す" 0 "（ADR-151 の基準の作り直しの 1 件を除く）"

reset_branch
printf '# 書き換えた\nchanges: []\n' >"$tmp/repo/$legacy"
git -C "$tmp/repo" commit -q -am reset
expect "reset_base と同じ中身の changeset の書き換えは通す" 0 "（ADR-151 の基準の作り直しの 1 件を除く）"

reset_branch
git -C "$tmp/repo" mv "$legacy" "$changesets/20261208000900-add-status.yaml" && git -C "$tmp/repo" commit -q -m reset
expect "reset_base と同じ中身の changeset の、merge base の最後より後の名前への rename は通す" 0 "（ADR-151 の基準の作り直しの 1 件を除く）"

reset_branch
git -C "$tmp/repo" mv "$legacy" "$changesets/20261208000700-add-status.yaml" && git -C "$tmp/repo" commit -q -m reset
expect "作り直しは、merge base の最後より前の名前への rename を通さない" 1 "より前に並ぶ名前の changeset を足しています"

reset_branch
git -C "$tmp/repo" rm -q "$legacy" "$applied" && git -C "$tmp/repo" commit -q -m reset
expect "reset_base の後に main へ足した changeset は、作り直しと一緒に消しても止める" 1 "D	$applied"

# 作り直しが main に入った後：merge base での中身が reset_base と違うので、外さない。
git -C "$tmp/repo" checkout -q main
printf '# 作り直した\nchanges: []\n' >"$tmp/repo/$legacy"
commit_all rebuilt
reset_branch
printf '# もう一度書き換えた\nchanges: []\n' >"$tmp/repo/$legacy"
git -C "$tmp/repo" commit -q -am again
expect "merge base での中身が reset_base と違う changeset の書き換えは止める" 1 "M	$legacy"
# ADR-151, #914 で消す（ここまで）

# 足す changeset は、merge base のどの changeset よりも後の名前にする。前に並ぶと、新しい DB と適用済みの DB で適用順が食い違う。
git -C "$tmp/repo" checkout -q main
printf 'changes: []\n' >"$tmp/repo/$changesets/20261210000000-add-later.yaml"
commit_all later
reset_branch
printf 'changes: []\n' >"$tmp/repo/$changesets/20261209000000-add-older.yaml"
commit_all older
expect "merge base の最後の changeset より前に並ぶ名前の追加は止める" 1 "    $changesets/20261209000000-add-older.yaml"

reset_branch
printf 'changes: []\n' >"$tmp/repo/$changesets/20261211000000-add-newer.yaml"
commit_all newer
expect "merge base の最後の changeset より後に並ぶ名前の追加は通す" 0 "OK   applied-changesets: 適用した changeset は変わっていない"

# 2つの検査は、片方が失敗しても、もう片方の結果を出す。
reset_branch
printf '# また書き換えた\nchanges: []\n' >"$tmp/repo/$applied"
printf 'changes: []\n' >"$tmp/repo/$changesets/20261209000000-add-older.yaml"
commit_all both
expect "書き換えと前に並ぶ名前の追加を両方とも出す（書き換え）" 1 "M	$applied"
expect "書き換えと前に並ぶ名前の追加を両方とも出す（名前の順）" 1 "    $changesets/20261209000000-add-older.yaml"

[ "$failures" -eq 0 ] && echo "all passed" || exit 1

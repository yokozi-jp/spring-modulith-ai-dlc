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
# 実行するのは、check.sh が固定する一覧の hash を、この検査の一覧の hash に替えた写し（下の check）。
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

mkdir -p "$tmp/repo/$changesets"
git -C "$tmp/repo" init -q -b main
printf '# 状態の列を足す。\nchanges: []\n' >"$tmp/repo/$changesets/008-add-status.yaml"
git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m base

# 一度だけの基準の作り直し（ADR-151）の一覧。
reset_list="tooling/applied-changesets/baseline-reset.tsv"
cs008="$changesets/008-add-status.yaml"
blob008="$(git -C "$tmp/repo" rev-parse "main:$cs008")"
reset_rows() {
  printf '# 作り直した changeset\n'
  printf '%s\t%s\n' "$@"
}
write_reset_list() {
  mkdir -p "$tmp/repo/tooling/applied-changesets"
  reset_rows "$@" >"$tmp/repo/$reset_list"
}
# 固定する一覧は 008 の 1 行だけ。替え損ねると、一覧で通すケースが固定した hash と合わずに失敗する。
pinned="$(reset_rows "$cs008" "$blob008" | sha256sum | cut -d' ' -f1)"
sed "s/^reset_sha256=.*/reset_sha256=$pinned/" "$dir/check.sh" >"$tmp/check.sh"
chmod +x "$tmp/check.sh"

reset_branch
printf 'changes: []\n' >"$tmp/repo/$changesets/009-new.yaml"
git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m add
expect "新しい changeset の追加は通す" 0 "OK   applied-changesets"

# PR #842 で実際にあった誤り：適用済みの changeset のコメントだけを書き換えた。
reset_branch
printf '# 記録の状態の列を足す。\nchanges: []\n' >"$tmp/repo/$changesets/008-add-status.yaml"
git -C "$tmp/repo" commit -q -am comment
expect "適用した changeset のコメントの書き換えを止める" 1 "M	$changesets/008-add-status.yaml"
expect "サブディレクトリから実行しても止める" 1 "M	$changesets/008-add-status.yaml" backend

reset_branch
git -C "$tmp/repo" rm -q "$changesets/008-add-status.yaml" && git -C "$tmp/repo" commit -q -m delete
expect "適用した changeset の削除を止める" 1 "D	$changesets/008-add-status.yaml"

reset_branch
git -C "$tmp/repo" mv "$changesets/008-add-status.yaml" "$changesets/008-renamed.yaml" && git -C "$tmp/repo" commit -q -m rename
expect "適用した changeset の rename を止める" 1 "D	$changesets/008-add-status.yaml"


# 一度だけの基準の作り直し（ADR-151）：固定した中身の一覧の行（パスと merge base での blob）の changeset だけを通す。
reset_branch
write_reset_list "$cs008" "$blob008"
git -C "$tmp/repo" rm -q "$cs008" && git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m reset
expect "一覧の blob を merge base が持つ changeset の削除は通す" 0 "1 件のほかは変わっていない（ADR-151）"

reset_branch
write_reset_list "$cs008" "$blob008"
printf '# 書き換えた\nchanges: []\n' >"$tmp/repo/$cs008"
git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m reset
expect "一覧の blob を merge base が持つ changeset の書き換えは通す" 0 "（ADR-151）"

reset_branch
write_reset_list "$cs008" "$blob008"
git -C "$tmp/repo" mv "$cs008" "$changesets/20261208000800-add-status.yaml" && git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m reset
expect "一覧の blob を merge base が持つ changeset の rename は通す" 0 "1 件のほかは変わっていない（ADR-151）"

# 一覧に無い changeset は、一覧があっても止める。
git -C "$tmp/repo" checkout -q main
printf 'changes: []\n' >"$tmp/repo/$changesets/010-other.yaml"
git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m other
reset_branch
write_reset_list "$cs008" "$blob008"
git -C "$tmp/repo" rm -q "$cs008" "$changesets/010-other.yaml" && git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m reset
expect "一覧に無い changeset の削除は止める" 1 "D	$changesets/010-other.yaml"

# 一覧の行は、足した changeset の名前の順の検査を外さない。
reset_branch
write_reset_list "$cs008" "$blob008"
git -C "$tmp/repo" mv "$cs008" "$changesets/009-add-status.yaml" && git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m reset
expect "一覧の changeset を merge base の最後より前の名前へ rename すれば止める" 1 "より前に並ぶ名前の changeset を足しています"

# merge base に一覧が無くても、固定した中身と違う一覧の行は効かない。
reset_branch
write_reset_list "$cs008" "$blob008" "$changesets/010-other.yaml" "$(git -C "$tmp/repo" rev-parse "main:$changesets/010-other.yaml")"
git -C "$tmp/repo" rm -q "$cs008" "$changesets/010-other.yaml" && git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m reset
expect "固定した中身と違う一覧は止める" 1 "で固定した中身と違います"

reset_branch
write_reset_list "$cs008" "$blob008"
git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m unused
expect "一覧の行が指す changeset を変えていなければ止める" 1 "の行が指す changeset を変えていません"

# 作り直しが main に入った後：merge base は新しい中身を持つので、一覧の行は効かず、一覧も変えられない。
reset_branch
write_reset_list "$cs008" "$blob008"
printf '# 作り直した\nchanges: []\n' >"$tmp/repo/$cs008"
git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m reset
git -C "$tmp/repo" checkout -q main && git -C "$tmp/repo" merge -q --ff-only work
reset_branch
printf '# もう一度書き換えた\nchanges: []\n' >"$tmp/repo/$cs008"
git -C "$tmp/repo" commit -q -am again
expect "作り直しが main に入った後の書き換えは止める" 1 "M	$cs008"

reset_branch
write_reset_list "$cs008" "$blob008" "$changesets/010-other.yaml" "$(git -C "$tmp/repo" rev-parse "main:$changesets/010-other.yaml")"
git -C "$tmp/repo" rm -q "$changesets/010-other.yaml" && git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m append
expect "main に入った一覧に行を足せば止める" 1 "で固定した中身と違います"

reset_branch
git -C "$tmp/repo" rm -q "$reset_list" && git -C "$tmp/repo" commit -q -m drop
expect "main に入った一覧を消すのは通す" 0 "OK   applied-changesets: 適用した changeset は変わっていない"

# 一覧を消した後に、今の main の blob の行を足して戻し、適用した changeset を消す道を塞ぐ。
git -C "$tmp/repo" checkout -q main && git -C "$tmp/repo" merge -q --ff-only work
reset_branch
write_reset_list "$cs008" "$blob008" "$changesets/010-other.yaml" "$(git -C "$tmp/repo" rev-parse "main:$changesets/010-other.yaml")"
git -C "$tmp/repo" rm -q "$changesets/010-other.yaml" && git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m readd
expect "消した一覧に行を足して戻せば止める" 1 "で固定した中身と違います"

# 足す changeset は、merge base のどの changeset よりも後の名前にする。前に並ぶと、新しい DB と適用済みの DB で適用順が食い違う。
git -C "$tmp/repo" checkout -q main
printf 'changes: []\n' >"$tmp/repo/$changesets/20261210000000-add-flag.yaml"
git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m flag
reset_branch
printf 'changes: []\n' >"$tmp/repo/$changesets/20261209000000-add-older.yaml"
git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m older
expect "merge base の最後の changeset より前に並ぶ名前の追加は止める" 1 "    $changesets/20261209000000-add-older.yaml"

reset_branch
printf 'changes: []\n' >"$tmp/repo/$changesets/20261211000000-add-newer.yaml"
git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m newer
expect "merge base の最後の changeset より後に並ぶ名前の追加は通す" 0 "OK   applied-changesets: 適用した changeset は変わっていない"

[ "$failures" -eq 0 ] && echo "all passed" || exit 1

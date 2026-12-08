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
expect() {
  local label="$1" want="$2" fragment="$3" from="${4:-.}" code
  (cd "$tmp/repo/$from" && CHANGESETS_DIFF_BASE=main "$dir/check.sh") >"$out" 2>&1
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
printf '# 支払いの状態の列を足す。\nchanges: []\n' >"$tmp/repo/$changesets/008-add-payment-status.yaml"
git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m base

reset_branch
printf 'changes: []\n' >"$tmp/repo/$changesets/009-new.yaml"
git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m add
expect "新しい changeset の追加は通す" 0 "OK   applied-changesets"

# PR #842 で実際にあった誤り：適用済みの changeset のコメントだけを書き換えた。
reset_branch
printf '# 決済記録の状態の列を足す。\nchanges: []\n' >"$tmp/repo/$changesets/008-add-payment-status.yaml"
git -C "$tmp/repo" commit -q -am comment
expect "適用した changeset のコメントの書き換えを止める" 1 "M	$changesets/008-add-payment-status.yaml"
expect "サブディレクトリから実行しても止める" 1 "M	$changesets/008-add-payment-status.yaml" backend

reset_branch
git -C "$tmp/repo" rm -q "$changesets/008-add-payment-status.yaml" && git -C "$tmp/repo" commit -q -m delete
expect "適用した changeset の削除を止める" 1 "D	$changesets/008-add-payment-status.yaml"

reset_branch
git -C "$tmp/repo" mv "$changesets/008-add-payment-status.yaml" "$changesets/008-renamed.yaml" && git -C "$tmp/repo" commit -q -m rename
expect "適用した changeset の rename を止める" 1 "D	$changesets/008-add-payment-status.yaml"

# 一度だけの基準の作り直し（ADR-151）：baseline-reset.tsv の行（パスと merge base での blob）の changeset だけを通す。
reset_list="tooling/applied-changesets/baseline-reset.tsv"
cs008="$changesets/008-add-payment-status.yaml"
blob008="$(git -C "$tmp/repo" rev-parse "main:$cs008")"
write_reset_list() {
  mkdir -p "$tmp/repo/tooling/applied-changesets"
  printf '# 作り直した changeset\n' >"$tmp/repo/$reset_list"
  printf '%s\t%s\n' "$@" >>"$tmp/repo/$reset_list"
}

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
write_reset_list "$cs008" "0000000000000000000000000000000000000000"
git -C "$tmp/repo" rm -q "$cs008" && git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m reset
expect "一覧の blob と merge base の中身が違えば止める" 1 "D	$cs008"

# 一覧に無い changeset は、一覧があっても止める。
git -C "$tmp/repo" checkout -q main
printf 'changes: []\n' >"$tmp/repo/$changesets/010-other.yaml"
git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m other
reset_branch
write_reset_list "$cs008" "$blob008"
git -C "$tmp/repo" rm -q "$cs008" "$changesets/010-other.yaml" && git -C "$tmp/repo" add -A && git -C "$tmp/repo" commit -q -m reset
expect "一覧に無い changeset の削除は止める" 1 "D	$changesets/010-other.yaml"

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
expect "main に入った一覧に行を足せば止める" 1 "$reset_list を書き換えています"

reset_branch
git -C "$tmp/repo" rm -q "$reset_list" && git -C "$tmp/repo" commit -q -m drop
expect "main に入った一覧を消すのは通す" 0 "OK   applied-changesets: 適用した changeset は変わっていない"

[ "$failures" -eq 0 ] && echo "all passed" || exit 1

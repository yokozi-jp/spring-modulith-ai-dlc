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

[ "$failures" -eq 0 ] && echo "all passed" || exit 1

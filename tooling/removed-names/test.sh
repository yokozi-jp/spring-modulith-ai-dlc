#!/usr/bin/env bash
# test.sh: check.sh を一時のリポジトリで検査する。
# 実行: bash tooling/removed-names/test.sh（task okf-check が、removed-names-test として実行する）
set -u

dir="$(cd "$(dirname "$0")" && pwd)"
# 一時のリポジトリへの git を、本物のリポジトリと利用者の git の設定から切り離す（task lint-scratch-git が source の位置を検査する）。
. "$dir/../scratch-git/scratch-git.sh" || exit 1
tmp="$(mktemp -d)"
out="$tmp/out"
trap 'rm -rf "$tmp"' EXIT
failures=0

# expect <label> <exit code> <output fragment> [実行するディレクトリ（リポジトリの根からの相対）]
expect() {
  local label="$1" want="$2" fragment="$3" from="${4:-.}" code
  (cd "$tmp/repo/$from" && "$dir/check.sh" "$tmp/names.txt") >"$out" 2>&1
  code=$?
  if [ "$code" != "$want" ] || ! grep -qF -- "$fragment" "$out"; then
    echo "FAIL: $label (exit $code, want $want; fragment '$fragment')"
    sed 's/^/    /' "$out"
    failures=$((failures + 1))
  fi
}

changesets="backend/src/main/resources/db/changelog/changesets"
mkdir -p "$tmp/repo/docs/adr" "$tmp/repo/docs/backend" "$tmp/repo/.agents" "$tmp/repo/backend/src/generated" "$tmp/repo/$changesets"
git -C "$tmp/repo" init -q
printf '# 履歴\nOldWriter を使っていた。\n' >"$tmp/repo/docs/adr/ADR-001-history.md"
printf '# 規約\nNewWriter を使う。\n' >"$tmp/repo/docs/backend/rule.md"
printf 'OldWriter\n' >"$tmp/repo/backend/src/generated/Gen.java"
printf '# 運用の手順\nOldWriter を使っていた。\n' >"$tmp/repo/docs/backend/history.md"
printf '# コメントの行\nOldWriter\t^docs/backend/history\\.md:\n' >"$tmp/names.txt"
git -C "$tmp/repo" add -A

expect "names.txt に書いたパス、ADR、生成コードに残る旧名は許す" 0 "OK   removed-names"

printf '# OldWriter の列を足す。\n' >"$tmp/repo/$changesets/001-add-column.yaml"
git -C "$tmp/repo" add -A
expect "適用した changeset に残る旧名は、書き換えない履歴なので許す" 0 "OK   removed-names"

printf '# 規約\nOldWriter を使う。\n' >"$tmp/repo/docs/backend/rule.md"
git -C "$tmp/repo" add -A
expect "規約に残った旧名は失敗にする" 1 "削除した識別子 OldWriter が残っている"
expect "失敗の出力に残った場所を出す" 1 "docs/backend/rule.md:2"
expect "サブディレクトリから実行しても同じ範囲を見て失敗にする" 1 "削除した識別子 OldWriter が残っている" backend/src

printf '# 規約\nOldWriterXY は別の名前なので、語の境界で一致しない。\n' >"$tmp/repo/docs/backend/rule.md"
git -C "$tmp/repo" add -A
expect "別の識別子の一部は一致させない" 0 "OK   removed-names"

for file in AGENTS.md .kiro/steering/area.md .agents/skills/area/SKILL.md; do
  mkdir -p "$(dirname "$tmp/repo/$file")"
  printf 'OldWriter を使う。\n' >"$tmp/repo/$file"
  git -C "$tmp/repo" add -A
  expect "エージェントが読む $file に残った旧名も失敗にする" 1 "$file:1"
  git -C "$tmp/repo" rm -q --cached "$file"
  rm "$tmp/repo/$file"
done

printf 'OldWriter\t-\n' >"$tmp/names.txt"
expect "許すパスを書かない旧名は、ADR の外に残れば失敗にする" 1 "docs/backend/history.md:2"
if grep -qF "docs/adr/" "$out"; then
  echo "FAIL: 失敗の出力に、見ないはずの ADR が出た"
  sed 's/^/    /' "$out"
  failures=$((failures + 1))
fi

printf 'OldWriter ^docs/adr/ADR-001-\n' >"$tmp/names.txt"
expect "区切りがタブでない行は失敗にする" 1 "names.txt の行が"

printf 'OldWriter\t-\n' >"$tmp/names.txt"
printf '# ADR の索引\nOldWriter を使う。\n' >"$tmp/repo/docs/adr/index.md"
git -C "$tmp/repo" add -A
expect "ADR の本文の外（docs/adr/index.md）に残った旧名は失敗にする" 1 "docs/adr/index.md:2"
git -C "$tmp/repo" rm -q --cached docs/adr/index.md
rm "$tmp/repo/docs/adr/index.md"

printf 'old-task\t-\n' >"$tmp/names.txt"
printf '# 規約\ntask old-task を使う。\n' >"$tmp/repo/docs/backend/rule.md"
git -C "$tmp/repo" add -A
expect "ハイフンを含む Task の名前も、残っていれば失敗にする" 1 "削除した識別子 old-task が残っている"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"

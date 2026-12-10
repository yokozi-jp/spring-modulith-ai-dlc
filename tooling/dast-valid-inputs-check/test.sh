#!/usr/bin/env bash
# test.sh: dast-valid-inputs-check が、ID_SOURCES に無い path 変数、読む対象のない入力、理由のない除外で失敗することを確かめる。
# Run: bash tooling/dast-valid-inputs-check/test.sh (task dast-valid-inputs-check が本検査の前に実行する)

set -u

root="$(cd "$(dirname "$0")/../.." && pwd)"
check="$root/tooling/dast-valid-inputs-check/check.py"
tmp="$(mktemp -d)"
out="$(mktemp)"
trap 'rm -rf "$tmp" "$out"' EXIT
failures=0

contract="$root/openapi/openapi.yaml"
script="$root/docker/zap/scripts/httpsender/valid-inputs.js"
no_exclusions="$tmp/none.tsv"
printf '# 空\n' > "$no_exclusions"

# expect <名前> <終了コード> <出力に含まれる文字列> <契約> <script> <excluded.tsv>
expect() {
  local name="$1" code="$2" needle="$3"
  python3 "$check" "$4" "$5" "$6" > "$out" 2>&1
  local actual=$?
  if [ "$actual" -ne "$code" ] || ! grep -qF -- "$needle" "$out"; then
    echo "FAIL: $name (終了コード $actual、期待 $code、期待する出力: $needle)"
    sed 's/^/  | /' "$out"
    failures=$((failures + 1))
  else
    echo "ok: $name"
  fi
}

with_order="$tmp/with-order.yaml"
sed 's|^paths:$|paths:\n  /api/v1/orders/{orderId}: {}|' "$contract" > "$with_order"
no_id_source="$tmp/no-id-source.js"
sed 's/^  userId: {/  otherId: {/' "$script" > "$no_id_source"
no_variable="$tmp/no-variable.yaml"
printf 'paths:\n  /api/v1/orders: {}\n' > "$no_variable"

expect "今の契約と script は通る" 0 "ID_SOURCES か除外の一覧にあります" "$contract" "$script" "$no_exclusions"
expect "契約に足した path 変数が ID_SOURCES に無ければ失敗する" 1 "orderId" "$with_order" "$script" "$no_exclusions"
expect "失敗は ID_SOURCES に足すことを示す" 1 "ID_SOURCES に orderId の一覧の API と ID の選び方を足してください" "$with_order" "$script" "$no_exclusions"
expect "ID_SOURCES から変数を消すと失敗する" 1 "userId" "$contract" "$no_id_source" "$no_exclusions"
printf 'orderId\t作成した直後の ID で、一覧の API が無い\n' > "$tmp/orderId.tsv"
expect "理由つきの除外に足した変数は通る" 0 "ID_SOURCES か除外の一覧にあります" "$with_order" "$script" "$tmp/orderId.tsv"
printf 'userId\t既に ID_SOURCES にある\n' > "$tmp/stale-source.tsv"
expect "ID_SOURCES にある変数の除外は失敗する" 1 "除外の userId は ID_SOURCES にあります" "$contract" "$script" "$tmp/stale-source.tsv"
printf 'orderId\t契約から消えた\n' > "$tmp/stale-gone.tsv"
expect "契約にない変数の除外は失敗する" 1 "除外の orderId は契約の path 変数にありません" "$contract" "$script" "$tmp/stale-gone.tsv"
printf 'orderId\n' > "$tmp/no-reason.tsv"
expect "理由のない除外は失敗する" 1 "理由のない行" "$with_order" "$script" "$tmp/no-reason.tsv"
expect "path 変数が 1 つも読めない契約は失敗する" 1 "path 変数が 1 つもありません" "$no_variable" "$script" "$no_exclusions"
printf 'openapi: 3.1.0\n' > "$tmp/no-paths.yaml"
expect "paths のない契約は失敗する" 1 "paths が読めません" "$tmp/no-paths.yaml" "$script" "$no_exclusions"
: > "$tmp/empty.yaml"
expect "空の契約は失敗する" 1 "paths が読めません" "$tmp/empty.yaml" "$script" "$no_exclusions"
printf 'var other = {};\n' > "$tmp/no-block.js"
expect "ID_SOURCES が読めない script は失敗する" 1 "が見つかりません" "$contract" "$tmp/no-block.js" "$no_exclusions"

# ID_SOURCES の外の 2 字下げのキーと、ID_SOURCES の中の list、pick は、ID の取り先の変数名に数えない。
{ cat "$no_id_source"; printf 'var other = {\n  userId: {},\n};\n'; } > "$tmp/key-outside-block.js"
expect "ID_SOURCES の外のキーは数えない" 1 "path 変数 userId" "$contract" "$tmp/key-outside-block.js" "$no_exclusions"
sed 's|^paths:$|paths:\n  /api/v1/lists/{list}: {}|' "$contract" > "$tmp/with-list.yaml"
expect "ID_SOURCES の中の list は変数名に数えない" 1 "path 変数 list" "$tmp/with-list.yaml" "$script" "$no_exclusions"

[ "$failures" -eq 0 ] || { echo "$failures 件失敗"; exit 1; }

#!/usr/bin/env bash
# test.sh: docs-links.mjs を一時の docs で動かし、終了コードと出力の断片を確かめる。
# 実行: bash tooling/docs-links/test.sh（task okf-check が、docs-links-check として実際の docs の検査の前に実行する）
set -u

dir="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
out="$tmp/out"
trap 'rm -rf "$tmp"' EXIT
failures=0

# expect <label> <exit code> <output fragment>
expect() {
  local label="$1" want="$2" fragment="$3" code
  node "$dir/docs-links.mjs" "$tmp/repo/docs" >"$out" 2>&1
  code=$?
  if [ "$code" != "$want" ] || ! grep -qF -- "$fragment" "$out"; then
    echo "FAIL: $label (exit $code, want $want; fragment '$fragment')"
    sed 's/^/    /' "$out"
    failures=$((failures + 1))
  fi
}

# write <docs からの相対パス> <本文>
write() {
  mkdir -p "$(dirname "$tmp/repo/docs/$1")"
  printf '%s\n' "$2" >"$tmp/repo/docs/$1"
}

mkdir -p "$tmp/repo/tooling/check"
: >"$tmp/repo/tooling/check/check.sh"
: >"$tmp/repo/README.md"
write index.md '- [領域](area/index.md)：いつ読むか'
write area/index.md '- [規約](rule.md)：いつ読むか'
write area/rule.md '# 規約

[検査](../../tooling/check/check.sh)と[README](../../README.md "題")と[見出し](rule.md#規約)と[外](https://example.com/x)と[節](#規約)。
![図](../index.md)

[ref]: ../../tooling/check/
[^注]: 脚注は宛先を持たない。

`[コード](../../tooling/no-such.sh)` はインラインコードの中である。

```markdown
- [書式の例](file.md)：いつ読むか
```

````markdown
```shell
[入れ子の例](no-such-nested.md)
```
````

~~~markdown
```text
[チルダの中の例](no-such-tilde.md)
~~~'
expect "実在する相対パス、URL、見出し、コードの中の例、入れ子のコードの中の例は通す" 0 "docs-links OK: 相対パスのリンク 7 件"

write area/broken.md '[検査](../../tooling/no-such-tool/check.sh)'
expect "docs の外の存在しない .sh への ../ のリンクは失敗にする" 1 "docs/area/broken.md:1 -> ../../tooling/no-such-tool/check.sh"

write area/broken.md '[文書](../../NO-SUCH.md#節)'
expect "docs の外の存在しない .md への ../ のリンクは失敗にする" 1 "docs/area/broken.md:1 -> ../../NO-SUCH.md#節"

write area/broken.md '[文書](missing.md)'
expect "docs の中の存在しない文書へのリンクも失敗にする" 1 "docs/area/broken.md:1 -> missing.md"

write area/broken.md '[ref]: ../../tooling/no-such/'
expect "参照の定義の存在しない宛先も失敗にする" 1 "docs/area/broken.md:1 -> ../../tooling/no-such/"

write area/broken.md '````markdown
```text
````

[文書](missing.md)'
expect "内側に別のフェンスを持つコードブロックの後のリンクも見る" 1 "docs/area/broken.md:5 -> missing.md"

write area/broken.md '    ```text

[文書](missing.md)'
expect "4 つ以上の空白で字下げしたフェンス記号はフェンスではないので、その後のリンクも見る" 1 "docs/area/broken.md:3 -> missing.md"

mkdir -p "$tmp/repo/.kiro/steering"
: >"$tmp/repo/.kiro/steering/area.md"
write area/broken.md '[steering](../../.kiro/steering/area.md)
[s]: https://example.com/.kiro/steering/area.md'
expect "実在しても .kiro/ へのリンクは失敗にする" 1 "docs/area/broken.md:1 -> ../../.kiro/steering/area.md"
expect "参照の定義の URL で .kiro/ を指しても失敗にする" 1 "docs/area/broken.md:2 -> https://example.com/.kiro/steering/area.md"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "all passed"

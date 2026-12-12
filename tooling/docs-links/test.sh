#!/usr/bin/env bash
# test.sh: docs-links.mjs を一時の docs で動かし、終了コードと出力の断片を確かめる。
# 実行: bash tooling/docs-links/test.sh（task okf-check が、docs-links-check として実際の docs の検査の前に実行する）
set -u

dir="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
out="$tmp/out"
trap 'rm -rf "$tmp"' EXIT
failures=0

# テンプレートへの参照の検査は、空の baseline で動かす。
export DOCS_LINKS_BASELINE="$tmp/baseline.txt"
: >"$DOCS_LINKS_BASELINE"
tpl="https://github.com/yokozi-jp/spring-modulith-ai-dlc"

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


# テンプレートの Issue、PR、commit への参照。失敗の例は、ADR-135 の Context に実際に入っていた行（issue #681）である。
write area/broken.md "盗まれたセッションの Cookie も、使い続ければ切れない（[issue #681]($tpl/issues/681)）。"
expect "テンプレートの Issue の URL は失敗にする（大文字小文字は問わない）" 1 "area/broken.md: 一覧 0 行、実際 1 行（1）"

write area/broken.md "[commit]($tpl/commit/0123abc)
[blob]($tpl/blob/main/docs/index.md)
[PR]($tpl/pull/12)"
expect "テンプレートの commit、blob、PR の URL も失敗にする" 1 "実際 3 行（1,2,3）"

write area/broken.md 'リンクにしなくても、#681 のように番号で出典を示した行は失敗にする。'
expect "地の文の #番号は失敗にする" 1 "area/broken.md: 一覧 0 行、実際 1 行（1）"

write area/broken.md "[外部の Issue #12345](https://github.com/spring-projects/spring-boot/issues/12345)と [別の repo](https://github.com/yokozi-jp/other-repo/issues/1)と \`#681\` と C#12 と [節](#123-見出し)。
## 1 つ目の見出し
色は &#123; と書く。

\`\`\`text
#681 [issue]($tpl/issues/681)
\`\`\`"
expect "ほかのリポジトリの URL とその表示名の #番号、インラインコードとコードブロックの中、C#12、見出しのリンク、文字参照は通す" 0 "docs-links OK"

write area/broken.md "[commit]($tpl/commit/0123abc)と [実行]($tpl/actions/runs/1)と [raw](https://raw.githubusercontent.com/yokozi-jp/spring-modulith-ai-dlc/main/README.md)"
expect "テンプレートの URL は、issues などの path に限らず、リポジトリ名より後に path が続けば失敗にする" 1 "area/broken.md: 一覧 0 行、実際 1 行（1）"

write area/broken.md "別の repo の [README](https://github.com/yokozi-jp/spring-modulith-ai-dlc) を指す。"
expect "リポジトリの最上位だけを指す URL は通す" 0 "docs-links OK"

write area/broken.md 'yokozi-jp/spring-modulith-ai-dlc#357 は、リンクにしなくても番号で出典を示している。'
expect "owner/repo#番号は失敗にする" 1 "area/broken.md: 一覧 0 行、実際 1 行（1）"

write area/broken.md 'この変更は PR#12 で入った。'
expect "PR#番号は失敗にする" 1 "area/broken.md: 一覧 0 行、実際 1 行（1）"

# baseline は「ファイル<TAB>違反の行数」。行数が増えても減っても失敗にする。
write area/broken.md "[issue #681]($tpl/issues/681)
文を挟む。
[issue #682]($tpl/issues/682)"
printf 'area/broken.md\t2\n' >"$DOCS_LINKS_BASELINE"
expect "一覧の行数と同じなら通す" 0 "一覧の 1 ファイル"

printf 'area/broken.md\t1\n' >"$DOCS_LINKS_BASELINE"
expect "一覧のファイルに参照を足して行数が増えたら失敗にする" 1 "一覧 1 行、実際 2 行（1,3）"

printf 'area/broken.md\t3\n' >"$DOCS_LINKS_BASELINE"
expect "参照を消して行数が減ったら、一覧を直すよう失敗にする" 1 "一覧 3 行、実際 2 行"

write area/broken.md '参照を消したファイル。'
expect "参照がなくなったファイルが一覧に残っていたら失敗にする" 1 "一覧 3 行、実際 0 行（一覧から外す）"
: >"$DOCS_LINKS_BASELINE"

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

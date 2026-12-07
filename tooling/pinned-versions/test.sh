#!/usr/bin/env bash
# test.sh: check.sh が、版のずれ、一致しない正規表現、無いファイルで失敗し、実際のリポジトリで通ることを確かめる。
# 実行: bash tooling/pinned-versions/test.sh（task lint-pinned-versions が実行する）
set -u

dir="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$dir/../.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

# expect <label> <exit code> <pins.tsv> <根> <出力の断片>...
expect() {
  local label="$1" want="$2" pins="$3" from="$4" code fragment
  shift 4
  "$dir/check.sh" "$pins" "$from" >"$tmp/out" 2>&1
  code=$?
  for fragment in "$@"; do
    if [ "$code" != "$want" ] || ! grep -qF -- "$fragment" "$tmp/out"; then
      echo "FAIL: $label (exit $code, want $want; fragment '$fragment')"
      sed 's/^/    /' "$tmp/out"
      failures=$((failures + 1))
      return
    fi
  done
}

# 小さな fixture。tool の組は2つのファイルに版を書き、b.yml は同じ版を2行に書く。
mkdir -p "$tmp/repo/ci"
fixture() {
  printf 'SCAN_VERSION: v%s\n' "$1" >"$tmp/repo/ci/a.yml"
  printf 'image: tool:%s@sha\nother: tool:%s@sha\n' "$2" "${3:-$2}" >"$tmp/repo/b.yml"
}
pins="$tmp/pins.tsv"
printf '# コメントの行\n\ntool\tci/a.yml\tSCAN_VERSION: v([0-9.]+)\ntool\tb.yml\ttool:([0-9.]+)@\n' >"$pins"

fixture 1.2.3 1.2.3
expect "すべての場所の版が一致すれば通る" 0 "$pins" "$tmp/repo" "OK   pinned-versions: 1 組"

fixture 1.2.3 1.2.4
expect "1か所の版がずれれば、組とファイルと直し方を出して失敗する" 1 "$pins" "$tmp/repo" \
  "組 tool の版が食い違う。次のすべての場所を同じ版にそろえる" "ci/a.yml: 1.2.3" "b.yml: 1.2.4"

fixture 1.2.3 1.2.3 1.2.4
expect "同じファイルの2行目だけがずれても失敗する" 1 "$pins" "$tmp/repo" "組 tool の版が食い違う" "b.yml: 1.2.4"

fixture 1.2.3 1.2.3
printf 'version: 1.2.3\n' >"$tmp/repo/ci/a.yml"
expect "正規表現が何にも一致しなければ、組とファイルと直し方を出して失敗する" 1 "$pins" "$tmp/repo" \
  "組 tool の ci/a.yml に、正規表現 SCAN_VERSION: v([0-9.]+) に一致する行が無い" "pins.tsv の正規表現を直す"

fixture 1.2.3 1.2.3
rm "$tmp/repo/ci/a.yml"
expect "ファイルが無ければ、組とファイルと直し方を出して失敗する" 1 "$pins" "$tmp/repo" \
  "組 tool の ci/a.yml が無い" "pins.tsv のパスを直し"

fixture 1.2.3 1.2.3
printf 'tool\tci/a.yml\tSCAN_VERSION: v[0-9.]+\ntool\tb.yml\ttool:([0-9.]+)@\n' >"$tmp/bad.tsv"
expect "capture group の無い正規表現は失敗する" 1 "$tmp/bad.tsv" "$tmp/repo" "capture group を1つだけ持つ"

printf 'tool\tci/a.yml\tSCAN_VERSION: v([0-9.]+)\n' >"$tmp/bad.tsv"
expect "1行だけの組は、比べる相手が無いので失敗する" 1 "$tmp/bad.tsv" "$tmp/repo" "組 tool の行が pins.tsv に1つしかない"

printf 'tool ci/a.yml SCAN_VERSION: v([0-9.]+)\n' >"$tmp/bad.tsv"
expect "区切りがタブでない行は失敗する" 1 "$tmp/bad.tsv" "$tmp/repo" "1 行目が「組<TAB>ファイル<TAB>正規表現」の形でない"

printf '# コメントだけ\n' >"$tmp/bad.tsv"
expect "組の行が無い pins.tsv は失敗する" 1 "$tmp/bad.tsv" "$tmp/repo" "pins.tsv に組の行が無い"

expect "実際のリポジトリは通る" 0 "$dir/pins.tsv" "$root" "OK   pinned-versions:"

# 実際の pins.tsv とファイルの写しに、過去の誤りを戻す。
real="$tmp/real"
while IFS=$'\t' read -r group file _; do
  case "$group" in '' | '#'*) continue ;; esac
  mkdir -p "$real/$(dirname "$file")" && cp "$root/$file" "$real/$file"
done <"$dir/pins.tsv"

# #501 の前の trivy.yml は Trivy 本体の版を書かず、trivy-action の既定（v0.70.0）で動き、Taskfile の 0.74.0 とずれていた。
sed -i '/SCAN_TRIVY_VERSION: v/d' "$real/.github/workflows/trivy.yml"
expect "#501 の前の trivy.yml（本体の版を書かない）は失敗する" 1 "$dir/pins.tsv" "$real" \
  "組 trivy の .github/workflows/trivy.yml に、正規表現"
cp "$root/.github/workflows/trivy.yml" "$real/.github/workflows/trivy.yml"

# #424 では、手元の zizmor（1.29.0）と CI の zizmor（1.32.0）がずれ、CI だけが alert を出した。
sed -i -E 's/^zizmor = "[0-9.]+"$/zizmor = "1.29.0"/' "$real/mise.toml"
expect "#424 のように手元の zizmor だけ版が違えば失敗する" 1 "$dir/pins.tsv" "$real" \
  "組 zizmor の版が食い違う" "mise.toml: 1.29.0"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "OK   pinned-versions-test"

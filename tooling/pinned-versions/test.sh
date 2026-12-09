#!/usr/bin/env bash
# test.sh: check.sh が、版のずれ、読めない場所、壊れた pins.tsv で失敗し、実際のリポジトリで通ることを確かめる。
# 実行: bash tooling/pinned-versions/test.sh（task lint-pinned-versions が実行する）
set -u

dir="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$dir/../.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

# expect <label> <exit code> <pins.tsv> <根> <出力の断片>...
expect() {
  local label="$1" want="$2" pins="$3" from="$4" code fragment missing=""
  shift 4
  "$dir/check.sh" "$pins" "$from" >"$tmp/out" 2>&1
  code=$?
  for fragment in "$@"; do
    grep -qF -- "$fragment" "$tmp/out" || missing="$fragment"
  done
  if [ "$code" != "$want" ] || [ -n "$missing" ]; then
    echo "FAIL: $label (exit $code, want $want; missing fragment '$missing')"
    sed 's/^/    /' "$tmp/out"
    failures=$((failures + 1))
  fi
}

# refute <label> <出力に出ない断片>...: 直前の expect の出力に、誤った案内が混ざらないことを確かめる。
refute() {
  local label="$1" fragment
  shift
  for fragment in "$@"; do
    if grep -qF -- "$fragment" "$tmp/out"; then
      echo "FAIL: $label (unexpected fragment '$fragment')"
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
# 行の誤りの検査では、b.yml の1行だけを読む。残る場所が1つになっても、場所の数の誤りを重ねて出さないことを見る。
one="$tmp/one.tsv"
printf 'tool\tci/a.yml\tSCAN_VERSION: v([0-9.]+)\ntool\tb.yml\t^image: tool:([0-9.]+)@\n' >"$one"

fixture 1.2.3 1.2.3
expect "すべての場所の版が一致すれば通る" 0 "$pins" "$tmp/repo" "OK   pinned-versions: 1 組"

fixture 1.2.3 1.2.4
expect "1か所の版がずれれば、組と場所と直し方を出して失敗する" 1 "$pins" "$tmp/repo" \
  "組 tool の版が食い違う。次のすべての場所を同じ版にそろえる" "ci/a.yml:1: 1.2.3" "b.yml:1: 1.2.4"

fixture 1.2.3 1.2.3 1.2.4
expect "同じファイルの2行目だけがずれても失敗する" 1 "$pins" "$tmp/repo" "組 tool の版が食い違う" "b.yml:2: 1.2.4"

fixture 1.2.3 1.2.3
printf 'version: 1.2.3\n' >"$tmp/repo/ci/a.yml"
expect "正規表現が何にも一致しなければ、組とファイルと直し方を出して失敗する" 1 "$one" "$tmp/repo" \
  "組 tool の ci/a.yml に、正規表現 SCAN_VERSION: v([0-9.]+) に一致する行が無い" "pins.tsv の正規表現を直す"
refute "一致しない行の組に、場所の数の誤りを重ねない" "版を読めた場所が"

fixture 1.2.3 1.2.3
rm "$tmp/repo/ci/a.yml"
expect "ファイルが無ければ、組とファイルと直し方を出して失敗する" 1 "$one" "$tmp/repo" \
  "組 tool の ci/a.yml が無い" "pins.tsv のパスを直し"
refute "無いファイルの組に、場所の数の誤りを重ねない" "版を読めた場所が"

fixture 1.2.3 1.2.3
printf 'tool\tci/a.yml\tSCAN_VERSION: v[0-9.]+\ntool\tb.yml\t^image: tool:([0-9.]+)@\n' >"$tmp/bad.tsv"
expect "capture group の無い正規表現は失敗する" 1 "$tmp/bad.tsv" "$tmp/repo" "capture group を1つだけ持つ"
refute "capture group の無い行の組に、場所の数の誤りを重ねない" "版を読めた場所が"

printf 'tool\tci/a.yml\tSCAN_VERSION: v([0-9.]+\ntool\tb.yml\t^image: tool:([0-9.]+)@\n' >"$tmp/bad.tsv"
expect "不正な正規表現は、不正と出して失敗する" 1 "$tmp/bad.tsv" "$tmp/repo" \
  "組 tool の ci/a.yml の正規表現 SCAN_VERSION: v([0-9.]+ が不正"
refute "不正な正規表現に、一致しない行、場所の数の誤り、bash のエラーを重ねない" "一致する行が無い" "版を読めた場所が" "[["

printf 'tool\tci/a.yml\tSCAN_VERSION: v([0-9.]+)\n' >"$tmp/bad.tsv"
expect "場所が1つだけの組は、比べる相手が無いので失敗する" 1 "$tmp/bad.tsv" "$tmp/repo" "組 tool で版を読めた場所が 1 つしかない"

printf 'tool\tci/a.yml\tSCAN_VERSION: v([0-9.]+)\ntool\tci/a.yml\tSCAN_VERSION: v([0-9.]+)\n' >"$tmp/bad.tsv"
expect "同じ行を2つ書いた組は、場所が1つなので失敗する" 1 "$tmp/bad.tsv" "$tmp/repo" "組 tool で版を読めた場所が 1 つしかない"

printf 'tool\tb.yml\t^image: tool:([0-9.]+)@\ntool\tb.yml\t^image: tool:([0-9.]+)\n' >"$tmp/bad.tsv"
expect "別の正規表現が同じ行に一致しても、場所は1つに数える" 1 "$tmp/bad.tsv" "$tmp/repo" "組 tool で版を読めた場所が 1 つしかない"

printf 'tool\tb.yml\t^image: tool:([0-9.]+)@\ntool\tb.yml\t^other: tool:([0-9.]+)@\n' >"$tmp/same.tsv"
expect "同じファイルの別の行を別の正規表現で読む組は通る" 0 "$tmp/same.tsv" "$tmp/repo" "OK   pinned-versions: 1 組"
fixture 1.2.3 1.2.3 1.2.4
expect "同じファイルの別の行を読む組も、ずれれば失敗する" 1 "$tmp/same.tsv" "$tmp/repo" "組 tool の版が食い違う" "b.yml:2: 1.2.4"

printf 'tool ci/a.yml SCAN_VERSION: v([0-9.]+)\n' >"$tmp/bad.tsv"
expect "区切りがタブでない行は失敗する" 1 "$tmp/bad.tsv" "$tmp/repo" "1 行目が「組<TAB>ファイル<TAB>正規表現」の形でない"

printf 'tool\tci/a.yml\tSCAN_VERSION: v([0-9.]+)\textra\ntool\tb.yml\ttool:([0-9.]+)@\n' >"$tmp/bad.tsv"
expect "4つ目の列を持つ行は失敗する" 1 "$tmp/bad.tsv" "$tmp/repo" "1 行目が「組<TAB>ファイル<TAB>正規表現」の形でない"

printf '# コメントだけ\n' >"$tmp/bad.tsv"
expect "組の行が無い pins.tsv は失敗する" 1 "$tmp/bad.tsv" "$tmp/repo" "pins.tsv に組の行が無い"

# README の技術スタック表の Backend の版と build.gradle の組を、実際の pins.tsv の正規表現で確かめる（#751）。
mkdir -p "$tmp/rv/backend"
# build.gradle の行を持つ組の、README と build.gradle の行だけを写す。
awk -F'\t' 'NR==FNR{if($2=="backend/build.gradle")g[$1];next} ($1 in g)&&($2=="README.md"||$2=="backend/build.gradle")' "$dir/pins.tsv" "$dir/pins.tsv" >"$tmp/rv.tsv"
gradle() {
  cat >"$tmp/rv/backend/build.gradle" <<'G'
    id 'org.springframework.boot' version '4.2.0'
    id 'org.jooq.jooq-codegen-gradle' version '3.21.9'
    languageVersion = JavaLanguageVersion.of(25)
    set('springModulithVersion', "2.2.0")
    testImplementation 'com.tngtech.archunit:archunit-junit5:1.5.1'
G
}
readme() {
  cat >"$tmp/rv/README.md" <<R
| Backend          | Java (Amazon Corretto)     | 25         |   |
| Backend          | Spring Boot                | 4.2.0      |   |
| Backend          | Spring Modulith            | 2.2.0      |   |
| Backend          | jOOQ                       | $1     |   |
| Backend          | ArchUnit                   | 1.5.1      |   |
R
}

gradle
readme 3.21.9
expect "README の Backend の版が build.gradle と一致すれば通る" 0 "$tmp/rv.tsv" "$tmp/rv" "OK   pinned-versions: 5 組"
readme 3.21.8
expect "README の Backend の版が build.gradle とずれれば失敗する" 1 "$tmp/rv.tsv" "$tmp/rv" \
  "組 jooq の版が食い違う" "README.md:4: 3.21.8" "backend/build.gradle:2: 3.21.9"
readme 3.21.9
sed -i '/archunit/d' "$tmp/rv/backend/build.gradle"
expect "build.gradle から版を読めなければ失敗する" 1 "$tmp/rv.tsv" "$tmp/rv" "組 archunit の backend/build.gradle に、正規表現"

expect "実際のリポジトリは通る" 0 "$dir/pins.tsv" "$root" "OK   pinned-versions:"

# 実際の pins.tsv とファイルの写しに、過去の誤りを戻す。
# check.sh は場所の一覧を出さないので、写すファイルは pins.tsv の2列目から取る。
real="$tmp/real"
while IFS= read -r file; do
  mkdir -p "$real/$(dirname "$file")" && cp "$root/$file" "$real/$file" || {
    echo "FAIL: pins.tsv の $file を写せない"
    failures=$((failures + 1))
  }
done < <(cut -s -f2 "$dir/pins.tsv" | sort -u)

# #501 の前の trivy.yml は Trivy 本体の版を書かず、trivy-action の既定（v0.70.0）で動き、Taskfile の 0.74.0 とずれていた。
sed -i '/SCAN_TRIVY_VERSION: v/d' "$real/.github/workflows/trivy.yml"
expect "#501 の前の trivy.yml（本体の版を書かない）は失敗する" 1 "$dir/pins.tsv" "$real" \
  "組 trivy の .github/workflows/trivy.yml に、正規表現"
cp "$root/.github/workflows/trivy.yml" "$real/.github/workflows/trivy.yml"

# #424 では、手元の zizmor（1.29.0）と CI の zizmor（1.32.0）がずれ、CI だけが alert を出した。
sed -i -E 's/^zizmor = "[0-9.]+"$/zizmor = "1.29.0"/' "$real/mise.toml"
expect "#424 のように手元の zizmor だけ版が違えば失敗する" 1 "$dir/pins.tsv" "$real" \
  "組 zizmor の版が食い違う" "mise.toml:$(grep -n '^zizmor = ' "$root/mise.toml" | cut -d: -f1): 1.29.0"
cp "$root/mise.toml" "$real/mise.toml"

# taskfile/security.yml の2つ目の aquasec/trivy だけ digest を変える。tag は同じなので、trivy の組では見つからない。
sed -i -E '0,/aquasec\/trivy:/! s/(aquasec\/trivy:[0-9.]+@sha256:)[0-9a-f]+/\1'"$(printf '0%.0s' {1..64})"'/' "$real/taskfile/security.yml"
expect "taskfile/security.yml の aquasec/trivy の digest が1か所だけ違えば失敗する" 1 "$dir/pins.tsv" "$real" \
  "組 trivy-image の版が食い違う" "@sha256:$(printf '0%.0s' {1..64})"
cp "$root/taskfile/security.yml" "$real/taskfile/security.yml"

if [ "$failures" -gt 0 ]; then
  echo "$failures failure(s)"
  exit 1
fi
echo "OK   pinned-versions-test"

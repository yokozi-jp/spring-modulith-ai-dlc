#!/usr/bin/env bash
# check.sh: Pull Request の本文の Evidence の Review の行に、/thermos を実行した commit か、実行しない理由があることを確かめる。
# 実行: check.sh <本文のファイル>（CI は conventional-commits.yml が PR の本文を渡す）
# 通る形：「- **Review:** /thermos <commit の SHA（7 から 40 桁）> ...」か「- **Review:** skip: <理由>」。
# Pull Request は /thermos の指摘を直してから作る（AGENTS.md の Git、docs/agents/rgdd.md のフェーズ 4）。
# 「Ready for review の前に実行する」のように後へ回した行は、SHA が無いので止まる。
# ponytail: SHA が本当に /thermos を通した commit かは確かめない。形だけで、後回しと書き忘れを止める。
set -u

body="$(sed -e 's/<!--.*-->//g' "${1:?本文のファイルを渡す}")"
line="$(printf '%s\n' "$body" | grep -m1 -E '^[[:space:]]*-[[:space:]]+\*\*Review:\*\*' || true)"
value="$(printf '%s\n' "$line" | sed -E 's/^[[:space:]]*-[[:space:]]+\*\*Review:\*\*[[:space:]]*//')"

if printf '%s\n' "$value" | grep -qE '/thermos[[:space:]]+`?[0-9a-f]{7,40}\b' ||
  printf '%s\n' "$value" | grep -qE '^skip:[[:space:]]*[^[:space:]]'; then
  echo "OK   pr-review-line: Review の行に /thermos の commit か、実行しない理由がある"
  exit 0
fi

{
  if [ -z "$line" ]; then
    echo "✗ Pull Request の本文に「- **Review:**」の行がありません。"
  else
    echo "✗ Review の行に、/thermos を実行した commit も、実行しない理由もありません：$line"
  fi
  echo "  /thermos の指摘を直してから Pull Request を作るため（AGENTS.md の Git）。"
  echo "  直し方：/thermos を実行して指摘を直し、「- **Review:** /thermos <レビューした commit の SHA>: <指摘と対応>」と書く。"
  echo "  docs の誤字だけなどで実行しないときは「- **Review:** skip: <理由>」と書く。規約：docs/agents/rgdd.md"
} >&2
exit 1

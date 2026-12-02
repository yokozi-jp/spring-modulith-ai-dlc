#!/usr/bin/env bash
# check.sh: Pull Request の本文の Evidence の Review の行に、/thermos を実行した commit か、実行しない理由があることを確かめる。
# 実行: check.sh <本文のファイル>。通る形の正本は docs/agents/rgdd.md のフェーズ 4。
# HTML のコメントと、``` で囲んだコードブロックの中は読まない。
# ponytail: SHA が本当に /thermos を通した commit かは確かめない。形だけで、後回しと書き忘れを止める。
set -u
export LC_ALL=C

body="$(perl -0pe 's/<!--.*?-->//gs; s/^[ \t]*```.*?^[ \t]*```[^\n]*$//gms' "${1:?本文のファイルを渡す}" | tr -d '\r')"
line="$(printf '%s\n' "$body" | grep -m1 -E '^[[:space:]]*-[[:space:]]+\*\*Review:\*\*' || true)"
value="$(printf '%s\n' "$line" | sed -E 's/^[[:space:]]*-[[:space:]]+\*\*Review:\*\*[[:space:]]*//')"

if printf '%s\n' "$value" | grep -qiE '^/thermos[[:space:]]+`?[0-9a-f]{7,40}([^0-9a-f]|$)' ||
  printf '%s\n' "$value" | grep -qiE '^skip:[[:space:]]*[^[:space:]]'; then
  echo "OK   pr-review-line: Review の行に /thermos の commit か、実行しない理由がある"
  exit 0
fi

{
  if [ -z "$line" ]; then
    echo "✗ Pull Request の本文に「- **Review:**」の行がありません。"
  else
    echo "✗ Review の行が「/thermos <commit の SHA>」でも「skip: <理由>」でも始まっていません：$line"
  fi
  echo "  理由：/thermos の指摘を直してから Pull Request を作るため。"
  echo "  直し方：/thermos を実行して指摘を直し、「- **Review:** /thermos <レビューした commit の SHA>: <指摘と対応>」と書く。実行しないときは「- **Review:** skip: <理由>」と書く。"
  echo "  規約：docs/agents/rgdd.md"
} >&2
exit 1

---
type: Convention
title: betterleaksの誤検知の除外
description: betterleaksの誤検知を`.betterleaks.toml`と`.betterleaksignore`で除外する書き方と、除外してはならない場合を定める。`scan-secrets`、`scan-secrets-all`、`lint-betterleaks`が誤検知で止めたとき、除外を足すときに読む。
tags: [convention, tooling, security, betterleaks]
---

# betterleaksの誤検知の除外

除外は行単位で書き、本物の秘密情報は除外しない。

- 除外は行単位にする。
  `.betterleaks.toml`の先頭にあるglobalの`filter`に、節を`||`でつないで足す。
  betterleaks v2は`allowlists`を持たない。
  `filter`が`true`を返した検出は捨てられる。
  各節は、`matchesAny(attributes["path"], [...])`と、検出の`finding["match"]`か`finding["line"]`を照合する`matchesAny`を、必ず`&&`で組み合わせる。
  `path`だけに一致する節は、そのファイルを丸ごと走査から外す。
  正規表現は`^`と`$`で固定する。
  キー名を含めて照合するときは`finding["match"]`を選ぶ。
  `finding["line"]`は一致した行の全規則の検出を消すため、同じ行の別のtokenも見逃す。
  値が決まっているときは`finding["secret"] == "<値>"`でもよい。
- `filter`は`[extend]`の前に書く。
  後ろに書くと`extend`の項目として読まれ、設定の読み込みで失敗する。
- path の配列は`matchesAny(attributes["path"], [`で始める。
  `lint-betterleaks`がその形から、検査するファイルを求める。
- 除外を足したら、`lint-betterleaks`で、そのファイルに置いたtokenが検出されることを確かめる。
- 履歴にだけ残る誤検知は、`.betterleaksignore`に秘密の値そのもののSHA-256（64桁の16進数）を1行足して除外する。
  値は`printf '%s' "$SECRET" | betterleaks fingerprint`で求める（末尾の改行を付けない）。
  `betterleaks git`を`-o <ファイル>`でJSONに書き出せば、各検出の`match.fingerprint`に同じ値がある。
  値で照合するので、同じ値はすべてのファイルとコミットで除外される。
  ダミーの値だけを足す。
  タスクは`--ignore-file .betterleaksignore`で渡す。
  v2は`.betterleaksignore`を自動で読み込まない。
- betterleaksが止めたとき、本物の秘密情報なら除外しない。pushしていれば無効化（rotate）する。

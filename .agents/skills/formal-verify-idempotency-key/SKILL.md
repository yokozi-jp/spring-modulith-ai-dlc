---
name: formal-verify-idempotency-key
description: Idempotency-Key の取り直しと再送の返し直し、期限切れの行の掃除を、PostgreSQL の READ COMMITTED と行ロックのモデルで、同じキーの複数の要求と掃除のジョブの全順序について TLA+ で検査する。JooqIdempotency、IdempotencyKeyWriter、IdempotencyKeyPurge、キーの表の changeset、ADR-126 の処理の流れを変えるときと、業務の処理の二重実行、再送の 500、別のペイロードの再送が通る、有効なキーが消えるのを疑うときに使う。
---

# Idempotency-Key の形式検証

同じ `Idempotency-Key`（テナント、利用者、キーの組）を持つ要求が複数と、期限切れの行を消す掃除のジョブが、同時に動くときのすべての順序を検査する。
道具は TLA+ の TLC である。
問いが「`INSERT ... ON CONFLICT DO UPDATE ... WHERE`、行ロック、`SKIP LOCKED` の DELETE がどう交互に並んでも、業務の処理が二重に実行されず、再送が定めた結果だけで終わるか」であり、テストでは文の間の割り込みと期限の境目を網羅できないためである。
検査の実行、結果の読み方、切り分け、モデルの直し方、同期コミットの進め方は `docs/agents/formal-verification.md` に従う。

## 実行する

```bash
tooling/formal-verify/check.sh .agents/skills/formal-verify-idempotency-key
tooling/formal-verify/mutants.py .agents/skills/formal-verify-idempotency-key
```

## 約束（不変条件）

| 名前                      | 約束                                                                                                                                         | 破れたときの害                                                   |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `AtMostOnce`              | 同じキーで commit した二つの業務の処理は、後の claim が先のキーの期限の後に来る。                                                            | 再送のたびに業務の処理（所属の変更など）が二重に実行される。     |
| `OnlyExpectedOutcomes`    | 再送は、実行、返し直し、ペイロードの不一致の 400、処理中の 409、業務の失敗のどれかで終わる。 | 再送が `NoDataFoundException` や `IllegalStateException` の 500 になる。 |
| `ReplayMatches`           | 返し直すのは、同じペイロードで commit した処理の Result だけである。ペイロードが違う再送は不一致の 400 になる。                              | 別の操作の Result が返り、成功したように見える。                 |
| `PurgeDeletesOnlyExpired` | 掃除は、現在時刻で期限を過ぎた行だけを消す。                                                                                                 | 有効なキーが消え、再送が新しい操作として二重に実行される。       |
| `PurgeDeleteFindsRow`      | 重なった二つの掃除の回が、同じ行を選ばない。                                                                                             | 空振りの DELETE が走り、掃除が行ロックに頼っていないと分かる。   |

## 設定と期待する結果

| 設定                           | 内容                                                                               | 期待する結果 |
| ------------------------------ | ---------------------------------------------------------------------------------- | ------------ |
| `two-requests-and-purge.cfg`   | 二つの要求が、ペイロードのどの組み合わせでも、掃除と、期限をまたいで同時に動く     | pass         |
| `overlapping-purges.cfg`       | 二つの要求と、ロックなしで重なる二つの掃除の回（`lock-at-most-for` を超えた回の最悪の場合）が、期限をまたいで同時に動く | pass         |
| `requests-terminate.cfg`       | 二つの要求が、公平性の下で必ず終わる（ロック待ちで止まらない）。`OnlyExpectedOutcomes` は終わらない要求を見逃すため、これで補う | pass         |
| `three-requests-and-purge.cfg` | 三つの要求（同じペイロード）が、掃除と、期限をまたいで同時に動く（取り直しの連鎖） | pass         |

## 切り分けの手がかり

- 各ステップが一つの SQL の文か、その文が PostgreSQL でその結果になるかを確かめる。
  モデルの冒頭の注記に、モデルが頼る PostgreSQL の振る舞いを並べてある。
- 最も大きな前提は、`ON CONFLICT DO UPDATE` が `WHERE` の偽でも既存の行をロックして、トランザクションの終わりまで持つことである。
  `claim-does-not-lock-the-row` の変異が示すとおり、この前提が崩れると掃除が行を消し、`fetchSingle` が 500 になる。
  PostgreSQL の版を上げたとき、または `claim` を `ON CONFLICT DO NOTHING` や別の文に変えたときは、この前提を結合テストで二つのトランザクションを使って確かめる。
- `OnlyExpectedOutcomes` が除くのは二つの状態である。
  claim がロックした行が、読むときに無い。
  commit 済みの行が Result を持たない。
- 時刻は、要求が `claim` の前に一度読み、掃除が 1 回の実行の前に一度読む。
  読んだ時刻は、文の実行の時刻より古くてよい。
  `AtMostOnce` は、`claim` の文を実行した時刻で比べる。

## 変更がこの検証に関わるか

関わるファイルは `covered-files.txt` にあり、次のコマンドが `CHANGED` を出せば関わる。
コマンドは、差分を読む `git diff` と、確かめた後に `covered-files.txt` に書く行も出す。
`task formal-verify-sync` がすべての検証スキルでこのコマンドを流し、CI は Pull Request ごとに流す。

```bash
tooling/formal-verify/sync-check.sh .agents/skills/formal-verify-idempotency-key
```

`application.yaml` は `connection-init-sql`（`lock_timeout`）と `idempotency-key` の節だけが関わる。
changeset は `includeAll` で読み込まれるため、新しい changeset は `covered-files.txt` の検査に出ない。
同期コミット以降に足した changeset がキーの表を変えていないかを、次のコマンドで確かめる。
出たら、一意索引、期限の列、RLS が前提を変えないかを読む。
既存の changeset の変更も拾うため、`--diff-filter=AM` にする。

```bash
git diff --name-only --diff-filter=AM "$(sed -n 's/^同期コミット：`\([0-9a-f]*\)`.*/\1/p' .agents/skills/formal-verify-idempotency-key/SKILL.md)" -- \
  backend/src/main/resources/db/changelog/changesets | xargs -r grep -l "t_idempotency_key"
```

キーを使う呼び出し元が増えたときは、次で `Idempotency.execute` の呼び出しが CommandHandler の `handle` の中だけかを確かめる。

```bash
grep -rn "idempotency.execute(" backend/src/main/java --include=*.java
```

## 対応表

モデルは `model/IdempotencyKey.tla` にある。
各アクションは一つの SQL の文か、トランザクションの終わりか、時刻の読み取りである。

| アクション                              | コード                                                                                                                                                      |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Start`                                 | `JooqIdempotency.execute` の `Instant.now(clock)` とペイロードのハッシュ                                                                                    |
| `ClaimInsert`                           | `IdempotencyKeyWriter.claim` の `INSERT`。行が無く、1 行入る                                                                                                |
| `ClaimRecreate`                         | `claim` の `DO UPDATE ... WHERE expires_at <= now`。期限切れの行を新しいキーとして取り直し、1 行                                                            |
| `ClaimLock`                             | `claim` の `DO UPDATE` の `WHERE` が偽。0 行で、行のロックは残る                                                                                            |
| `ClaimTimeout`                          | `ConflictTranslator.executeOrConflict`。`lock_timeout`（55P03）を `ConflictException`（`IDEMPOTENCY_IN_PROGRESS`）に変える                                  |
| `OperateOk`、`OperateFail`              | `operation.get()`。例外なら CommandHandler のトランザクションが rollback し、キーの行を残さない                                                            |
| `Save`                                  | `IdempotencyKeyWriter.saveResult`（`result_json` の UPDATE）                                                                                                |
| `Commit`                                | CommandHandler の `@Transactional` の commit                                                                                                                |
| `Select`                                | `JooqIdempotency.execute` の `select ... fetchSingle()`、`MessageDigest.isEqual`、`PAYLOAD_MISMATCH`、保存した Result の読み直し                            |
| `PurgeStart`                            | `IdempotencyKeyPurge.run` の `Instant.now(clock)`                                                                                                           |
| `PurgeSelect`                           | `IdempotencyKeyWriter.deleteMatching` の `SELECT ... WHERE expires_at <= now FOR UPDATE SKIP LOCKED`                                                        |
| `PurgeCommit`                           | 同じ文の `DELETE` と、`deleteInBatches` の `TransactionTemplate` の commit                                                                                 |

## 変異

変異は `model/mutants.toml` にあり、各項目の `change` が写すコードの退行である。

| 変異                            | 破れる約束                |
| ------------------------------- | ------------------------- |
| `overwrite-valid-key`           | `AtMostOnce`              |
| `claim-does-not-lock-the-row`   | `OnlyExpectedOutcomes`    |
| `failed-operation-keeps-key`    | `OnlyExpectedOutcomes`    |
| `no-payload-compare`            | `ReplayMatches`           |
| `purge-without-row-lock`        | `PurgeDeletesOnlyExpired` |
| `purge-ignores-expiry`          | `PurgeDeletesOnlyExpired` |
| `overlapping-purges-without-row-lock` | `PurgeDeleteFindsRow` |
| `overwrite-valid-key-in-three-requests` | `AtMostOnce`            |
| `no-lock-timeout`               | `RequestsTerminate`       |

`no-lock-timeout` は、ほかのトランザクションがキーを持つ間に `claim` が終われなくなる（`ClaimTimeout` が起きない）変異である。
モデルには `statement_timeout` も `idle_in_transaction_session_timeout` もないため、`SELECT ... FOR UPDATE SKIP LOCKED` の後に止まった掃除の回が行を持つ間、要求が終わらない（`requests-terminate.cfg` の性質）。
コードで `connection-init-sql` から `SET lock_timeout` を消すと、`claim` は、キーを持つトランザクションが終わるか、`statement_timeout` が文を取り消すまで待つ。
取り消しの SQLSTATE 57014 を `ConflictTranslator` は変えない（変えるのは 55P03 だけ）ため、要求は 409 の `IDEMPOTENCY_IN_PROGRESS` でなく 500 で終わる。
`overwrite-valid-key-in-three-requests` は、`overwrite-valid-key` と同じ退行を `three-requests-and-purge.cfg` に当てる。
三つの要求で初めて破れ、二つの要求では破れない変異は見つかっていない。

## 範囲と前提

検査の範囲は次のとおりで、これを超える保証はない。

- キーは一つ（一つの行）、要求は二つか三つ、掃除の回は一つか二つ、時刻は 0 から 4、保存期間は 2 である。
  実際の 24 時間は、時刻の刻みを粗くしたもので、順序の網羅には影響しない。
- 時刻はすべてのインスタンスで共有する一つの時計とする。
  インスタンス間の時計のずれは扱わない。
  掃除のインスタンスの時計が要求のインスタンスより進んでいると、要求の見る有効期間が内側で消える。
  これは保存期間が 24 時間であることに比べて小さいが、検査は保証しない。
- 掃除の回の重なり（ShedLock の `lock-at-most-for` を超えた回）は、ロックを持たない二つの回として扱う。
  ロックが排他を保つ場合は、重ならない場合に含まれる。
  ShedLock のロックそのものの排他、期限切れ、解放は `formal-verify-event-resubmission` が同じ provider で検査する。
  このスキルは、ロックが効かなくても、`SKIP LOCKED` の DELETE が行を二度消さないことを検査する。
  掃除が行を消す数と `batch-size` の繰り返しは、一つの行のモデルでは扱わない。
- テナント、利用者、モジュールごとの表、RLS は扱わない。
  キーの組が違えば行が違い、文は組をすべて条件に入れるため、行の間でロックは干渉しない。
  掃除がテナントを一つずつ束縛して回すことと、`batch-size` ごとのトランザクションの分割も扱わない。
  どちらも、掃除の文を一つの行に当てることに縮められる。
- Result の JSON の読み書き、`ConflictException` から 409 と `Retry-After` への変換は扱わない。
  `lock_timeout` の打ち切りは、`claim` が待っている間にいつでも起こるアクションとして足してある。
- クライアントの自動の再試行は、別の要求として扱う。
  同じ要求がトランザクションの途中でクラッシュすると、PostgreSQL が rollback して行ロックを放すため、`OperateFail` と同じである。
- 業務の失敗は、`@Transactional` が rollback する例外（既定は `RuntimeException` と `Error`）だけを扱う。
  CommandHandler が例外を握りつぶすか `noRollbackFor` を付けると、Result のないキーの行が commit され、再送は `IllegalStateException` になる。
  `failed-operation-keeps-key` の変異は、この退行を写す。
- 要求が `claim` の前に読んだ時刻は古くてよい。
  古い時刻の要求は、実時間で期限を過ぎたキーの Result を返し直しうる。
  これは保存期間の端の誤差として許し、`AtMostOnce` は `claim` の文を実行した時刻で比べる。
- `claim` の取り直しが `result_json` を NULL に戻す文（`setNull`）は、`Save` が必ず上書きするため、モデルでは見えない。
- 分離レベルは READ COMMITTED だけを扱う。

## 既知の発見

今のコードで破れる約束はない。

## 同期の記録

同期コミット：`883edd43e8b42c274adb1aff221fdb1412812852`（main。参照業務機能を消す Pull Request の土台）

参照業務機能を消す変更（ADR-151）の、関わるファイルの差分を読んだ。
`JooqIdempotency` と `IdempotencyKeyPurge` は、キーの表を jOOQ の生成したカタログからでなく、Bean の `ModuleRoles` のスキーマから引く。
`IdempotencyKeyPurge` は、テナントを一つずつ束縛するかを `ModuleRoles` の値で決める。
`ModuleRoleTransactionManager` は、テナントを要するかを同じ値で決める。
どれも表とモジュールの集め方だけの変更で、`claim`、`saveResult`、`select`、掃除の DELETE の文と順序は変わらない。
モデルはモジュールごとの表とテナントを扱わないため、モデルと設定は変えていない。
キーの表の changeset のうち、注文と商品の 029 と 033 は消え、残るのは `tenancy` の表である。
`idempotency.execute` の呼び出しは、テナントの CommandHandler の `handle` の中だけである。
`check.sh` の 4 つの設定は通り、`mutants.py` の 9 つの変異はすべて捕まった。

前の同期（`c5002fc926cc6b4c40e7591becdb9584f56844f3`）

前の同期コミット（`9787a47d276a18204556ae7224ecf9401818d74a`）からの関わるファイルの変更を読み、`covered-files.txt` に今の内容のハッシュを書いた。
#899 が、関わるファイルの `@SuppressWarnings` と、その理由のコメントを消した。差分は注釈とコメントだけで、コードの振る舞いは変わらず、モデルと設定は変えていない。
`IdempotencyKeyPurgeConfig` の変更（#883）は `@SuppressWarnings` の追加だけで、`application.yaml` の変更（#867）はコメントだけである。
キーの表を変える changeset はなく、`idempotency.execute` の呼び出しは CommandHandler の `handle` の中だけのままである。
モデルと設定は変えていない。

前の同期（`015cb07b10d550d6d1ab350a4b3126ab73986ba2`）

このコミットで、「変更がこの検証に関わるか」のファイルと対応表がモデルと一致することを確かめた。
読んだのは `JooqIdempotency`、`IdempotencyKeyWriter`、`IdempotencyKeyPurge`、`IdempotencyKeyTable`、`ConflictTranslator`、changeset 029、031、033 と ADR-126 である。
PostgreSQL の振る舞いはモデルの冒頭の注記に並べた前提で、版を決めて確かめてはいない。

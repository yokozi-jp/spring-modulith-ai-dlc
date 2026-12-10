---
name: formal-verify-aggregate-write
description: 集約の保存を、PostgreSQL の READ COMMITTED と行ロックのモデルで、二つの保存の全順序について TLA+ で検査する。TableWriter、ChildWriter、Repository の update、子のテーブルの一意制約、分離レベル、docs/database/postgresql-concurrency-control.md の保存の順序を変えるときと、更新の消失、集約の混ざり、デッドロック、422 や 500 の競合を疑うときに使う。
---

# 集約の保存の形式検証

同じ集約（親の行と子の行）を二つの要求が同時に保存するときの、すべての順序を検査する。
道具は TLA+ の TLC である。
問いが「二つのトランザクションの文がどう交互に並んでも、楽観的ロックと行ロックで保存が正しく直列になるか」であり、テストでは文の間の割り込みとロック待ちの解け方を網羅できないためである。
検査の実行、結果の読み方、切り分け、モデルの直し方、同期コミットの進め方は `docs/agents/formal-verification.md` に従う。

モデルにした保存の経路は、`TableWriter.update` を呼ぶ `JooqTenantRepository.update` である。
ルートの行（`m_tenant`）を `lock_no` で UPDATE してから、子の行を `ChildWriter` で入れ替える。
子の行は所属（`m_membership`、鍵は `user_id`）で、ルートの列は持たず `lock_no` だけを進める。
`Tenant` の `LAST_ADMIN`（管理者が 0 人にならない）は、読んだ所属で判定するため、同時の 2 つの保存が `NoLostUpdate` と `AggregateWhole` で直列になることに頼る。
`docs/database/postgresql-concurrency-control.md` の「親子のテーブルの保存の順序」に従う Repository は同じ形になるため、新しい集約もこの検査の範囲に入る。

## 実行する

```bash
tooling/formal-verify/check.sh .agents/skills/formal-verify-aggregate-write
tooling/formal-verify/mutants.py .agents/skills/formal-verify-aggregate-write
```

## 約束（不変条件）

| 名前                 | 約束                                                                                                                                                                                | 破れたときの害                                 |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `NoLostUpdate`       | コミットした二つの保存が、同じ版（`lock_no`）から始まらない。                                                                                                                       | 先の保存の変更が、後の保存で黙って消える。     |
| `AggregateWhole`     | コミットした集約の子の行は、最後にコミットした一つの保存の子の行と一致する。                                                                                                        | 二つの保存の所属が混ざったテナントが残る。     |
| `OnlyConflictErrors` | 競合に負けた保存は、再読み込みを促す 409（`ConflictException` の `VERSION` か `LOCK`）だけで失敗する。子の `UNIQUE` の 409 も、ルートの行ロックが防ぐため到達しないことを確かめる。 | 利用者に 422 や 500 が返り、原因が分からない。 |

## 設定と期待する結果

| 設定            | 内容                                                                     | 期待する結果 |
| --------------- | ------------------------------------------------------------------------ | ------------ |
| `two-saves.cfg` | 二つの要求が、最初の所属と保存する所属のどの組み合わせでも同時に保存する | pass         |

## 切り分けの手がかり

- 各ステップが一つの SQL の文か、その文が PostgreSQL でその結果になるかを確かめる。
  モデルの冒頭の注記に、モデルが頼る PostgreSQL の振る舞いを並べてある。
- 親の行のロックが二つの要求の子の行の文を順に並べるため、今のコードでは子の行の文がロックを待たない。
  親の行を先に書かない変更では、モデルは PostgreSQL より粗くなる（冒頭の注記）。
  その経路の違反は、結合テストで二つのトランザクションをその順序で動かして確かめる。

## 変更がこの検証に関わるか

関わるファイルは `covered-files.txt` にあり、次のコマンドが `CHANGED` を出せば関わる。
コマンドは、差分を読む `git diff` と、確かめた後に `covered-files.txt` に書く行も出す。
`task formal-verify-sync` がすべての検証スキルでこのコマンドを流し、CI は Pull Request ごとに流す。

```bash
tooling/formal-verify/sync-check.sh .agents/skills/formal-verify-aggregate-write
```

`application.yaml` は `connection-init-sql`（`lock_timeout` など）だけが関わる。
`ApiExceptionHandler` は、例外から HTTP のステータスへの対応だけが関わる。
`ModuleRoleTransactionManager` は、開始直後の `set_config` の一文と、開始前の拒否だけが関わる。
`ModuleRoles` は、どのトランザクションがテナントを要するか（その拒否の対象）だけが関わる。
両方とも、範囲と前提の `ModuleRoleTransactionManager` の項目に結びつく。
`TableWriter.update` の新しい呼び出し元（`JooqTenantRepository` 以外の Repository）ができたら、その保存の順序が同じかを確かめる。
違うなら、その経路をモデルに足す。
`m_membership` に所属を足す処理ができたら、同じトランザクションで `m_tenant.lock_no` を進めるかを確かめる（理由は `JooqTenantRepository.update` のコメント）。
`Tenant.java` とテナントのハンドラは、`ensureLockNo`、`lockNo`、`LAST_ADMIN` の判定、`update` を呼ぶ順序だけが関わる。

```bash
grep -rn "tableWriter.update(" backend/src/main/java --include=*.java
```

changeset は `includeAll` で読み込まれるため、新しい changeset は `covered-files.txt` の検査に出ない。
同期コミット以降に足した changeset が `m_tenant`、`m_membership`、`h_membership` を変えていないかを、次のコマンドで確かめる。
出たら、その changeset の索引、外部キー、ポリシーが保存の順序の前提を変えないかを読む。

```bash
git diff --name-only --diff-filter=A "$(sed -n 's/^同期コミット：`\([0-9a-f]*\)`.*/\1/p' .agents/skills/formal-verify-aggregate-write/SKILL.md)" -- \
  backend/src/main/resources/db/changelog/changesets | xargs -r grep -lE "m_tenant|m_membership|h_membership"
```

## 対応表

モデルは `model/AggregateWrite.tla` にある。
各アクションは一つの SQL の文か、トランザクションの終わりである。

| アクション          | コード                                                                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ScreenRead`        | 画面がテナントの所属を読んで `lock_no` を持つ（前の要求）。それを `expectedLockNo` として送り返す                                                                                           |
| `Find`              | CommandHandler の `JooqTenantRepository.findById`（multiset の一つの SELECT）と、`Tenant.ensureLockNo`                                                                                     |
| `UpdateRoot`        | `TableWriter.update`（`lock_no = expected` の `UPDATE ... RETURNING`。0 件なら `requireOneRow` が `ConflictException`）                                                                     |
| `ReadSaved`         | `ChildWriter.replace` の保存済みの `user_id` の SELECT と、それに続く文の順序の決定（保存後にない行の DELETE、残る行ごとの UPDATE、新しい行の複数行の INSERT）                              |
| `ChildOp`           | `ChildWriter` の DELETE（`DELETE ... RETURNING`。保存済みの `user_id` のうち集約にない行。返った行は同じトランザクションで `h_membership` へ複数行の INSERT で写す）、UPDATE（0 件は `IllegalStateException`）、複数行の INSERT（`uk_m_membership` の違反は `ConflictException`（`UNIQUE`）） |
| `OpsDone`、`Commit` | `@Transactional` のコミット                                                                                                                                                                 |
| `LockTimeout`       | `lock_timeout`（55P03）。`TableWriter` と `ChildWriter` のすべての文は `ConflictException`（`LOCK`）の 409                                                                                  |
| `Deadlock`          | PostgreSQL のデッドロックの検出（40P01）。どこも変換しない                                                                                                                                  |

## 変異

変異は `model/mutants.toml` にあり、各項目の `change` が写すコードの退行である。
`unbumped-root` は `TableWriter.update` が `lock_no` を比べるが進めない退行で、`NoLostUpdate` が破れる。

## 範囲と前提

検査の範囲は次のとおりで、これを超える保証はない。

- 集約は一つ、保存する要求は二つ、子の行の鍵は 2 個（`user_id` の 2 つ）。
- 各要求が保存する所属は、鍵のどの部分集合でもよい（空を含む）。
  今のコードは所属を足さず（`changeRole` は全行を残し、`removeMember` は 1 行を外す）、モデルはコードより広い。
  `LAST_ADMIN` は管理者のいるテナントだけを守るので、管理者のいないテナントの最後の所属を外すと、所属は空になる。
- 保存は `update` だけを扱う。
  集約の物理削除と版を比べない書き込みは、`TableWriter` に入口がないため扱わない。
- 集約の INSERT（`add`）と、ルートを書かずに子の行を書く処理（ADR-054 の Negative）は扱わない。
- 読み取りは一つの文（multiset）なので、文の時点のコミット済みの状態を見る。
  読み取りが二つの文に分かれる変更は扱わない。
- 分離レベルは READ COMMITTED だけを扱う。
- `ModuleRoleTransactionManager` のロールとテナントの設定は、トランザクションを始めた直後の `set_config` の一文で、ロックと文の順序を変えないため扱わない。
  テナントを束縛していない業務のトランザクションは、この一文の前に `IllegalStateException` で失敗し、呼び出し側は `CannotCreateTransactionException`（原因が `IllegalStateException`）を受ける。
  業務の SQL は一つも実行されない。
  リクエストはテナントを選ぶ前の業務の API を 403 にするため、保存の経路にはこの拒否が来ず、`OnlyConflictErrors` の対象にならない。
- 保存の間の RLS のテナントは一つとし、行のセキュリティ（RLS）のポリシーは扱わない。
  ポリシーは各文に `tenant_public_id` の条件を足すだけで、一つの保存の間テナントは変わらないため、ロックを待つ行と再評価（EvalPlanQual）の結果を変えない。
- `fk_2_m_membership`（`tenant_id` から `m_tenant`。`20261208002100-add-tenancy-foreign-keys`）を扱わない。
  子の INSERT は親の行を `FOR KEY SHARE` で確かめる。
  `FOR KEY SHARE` は `FOR UPDATE`（DELETE か、一意索引の列を変える UPDATE）だけと衝突する。
  その要求はルートの UPDATE で親の行のロックをすでに持ち、ルートを書く別の要求はそのロックを先に待つため、検査が待ちを増やさない。
  子の行をルートより先に書く順序にしたら、この前提は成り立たない（上の「切り分けの手がかり」の注記と同じ）。

- `fk_m_membership`（`user_id` から `m_user`。`20261208002100-add-tenancy-foreign-keys`）を扱わない。
  `m_membership` の子の INSERT は `m_user` の行を `FOR KEY SHARE` で確かめる。
  `m_user` の行はルートのロックの外にあるが、利用者の行を削除するか主キーを変える処理は今のコードになく、衝突しない。
  そうした処理を足したら、この前提は成り立たない。
- `JooqTenantRepository.update` が、保存の前に `m_user` から `user_id` を読む（`internalUserIds`）読み取りを扱わない。
  `m_user` の行は変わらないため、結果は同じである。
  所属する利用者の行がなければ `IllegalStateException` で、競合ではなく 500 になる。
- 履歴の表（`h_membership`）への INSERT を扱わない。
  履歴の表は一意制約も外部キーも持たず、親の行のロックを待たない。
  INSERT は DELETE と同じトランザクションにあり、失敗すると DELETE も戻るため、保存の成否と、ほかの要求から見える状態は変わらない。

## 既知の発見

なし。

## 同期の記録

#932 で `ApiExceptionHandler` の差分を読んだ。
足したのは `TenantMismatchException` を `/problems/tenant-mismatch` の 403 にする分岐だけで、更新の競合の 409 と 422 の対応は変わらない。
モデルと設定は変えていない。

同期コミット：`8e9c58041eff5db843ab4bdf7ad09167a257a928`（#961 の Pull Request の土台にした main）

#942 の merge 後に、同期コミット以降の main の差分を読み直した。
関わるファイルで変わったのは #942 が読んだ `ApiExceptionHandler` だけで、`TableWriter.update` の呼び出し元と `m_tenant`、`m_membership`、`h_membership` を変える changeset は増えていない。
モデルと設定は変えていない。

参照業務機能を消し（ADR-151）、その集約の Repository、ドメインモデル、ハンドラ、changeset を関わるファイルから外した。
`TableWriter.update` の本番の呼び出し元は `JooqTenantRepository` だけになり、モデルの注記、変数の説明、対応表、範囲と前提をテナントの保存に合わせた。
保存する所属の集合を、空を含むどの部分集合にも広げた。
`Tenant.removeMember` は、管理者のいないテナントの最後の所属を外せるためである。
状態の数は 1,965 から 3,380 に増え、`two-saves` は通り、4 つの変異はすべて捕まる。
`ModuleRoleTransactionManager` と `ModuleRoles` の差分は、静的な規則を Bean の値にしたもので、開始前の拒否と `set_config` の一文は変わらない。
`ModuleRoles` は、テナントを要するモジュールの集合を、main の静的な定数と同じくコンストラクタで一度だけ作り、`requiresTenant` はその集合で判定する。
テナントを要する名前は変わらない。
本番のモジュールは `tenancy` だけで、RLS の外にあるので、テナントの保存はこの拒否の対象にならない。
履歴の表の changeset の差分は、参照業務機能の履歴の表を除いただけで、`h_membership` は変わらない。
changeset の名前を UTC の日時の接頭辞にした改名は、id と、ほかの changeset を指すコメントだけを変え、表、索引、外部キーは変わらない。
テスト専用の harness の `JooqLedgerRepository` は `TableWriter.insert` だけを呼び、`update` を呼ばないので、範囲に入れない。
`docs/database/postgresql-concurrency-control.md` の差分は、UPDATE の例の表を `m_tenant` に替えたもので、`lock_no` を比べて 1 進める一文は変わらず、モデルと設定は変えていない。
読んだのはこのリポジトリのコードで、PostgreSQL の振る舞いはモデルの冒頭の注記に並べた前提である。

#961 で `ApiExceptionHandler.logFailure` の差分を読んだ。
変えたのは 401 と 403 のログの event 名と属性だけで、例外から HTTP のステータスへの対応と、更新の競合の 409 と 422 の対応は変わらない。
モデルと設定は変えていない。

これより前の同期の記録は、#912 を merge する前の git の履歴にある。

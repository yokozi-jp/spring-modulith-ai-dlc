---
name: formal-verify-event-resubmission
description: 失敗したイベント出版の再投入を、時間つきの TLA+ のモデルで、2 台のインスタンスと停止を含めて全順序検査する。再投入のジョブ、ロック、方針、ロックの中で古い出版を FAILED に戻す処理、event-publication.resubmission と spring.modulith.events の設定、Spring Modulith か ShedLock の版を変えるときと、リスナーの二重実行や再投入の漏れを疑うときに使う。
---

# イベント出版の再投入の形式検証

一つのイベント出版について、2 台のインスタンスの再投入のジョブ、ShedLock のロック、ロックの中で古い出版を `FAILED` に戻す処理、リスナーの配信、インスタンスの停止と再起動を、離散の時間の上ですべての順序で検査する。
道具は TLA+ の TLC である。
問いが「時間の条件と複数の台の実行がどう重なっても約束が守られるか」であり、テストではロックの期限切れや実行の遅れの重なりを作れないためである。
検査の実行、結果の読み方、切り分け、モデルの直し方、同期コミットの進め方は `docs/agents/formal-verification.md` に従う。

## 実行する

```bash
tooling/formal-verify/check.sh .agents/skills/formal-verify-event-resubmission
tooling/formal-verify/mutants.py .agents/skills/formal-verify-event-resubmission
```

## 約束（不変条件）

| 名前                               | 約束                                                                                                                                                                            | 破れたときの害                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `OneDeliveryAtATime`               | 一つの出版のリスナーが、同時に二つ動かない（待ちの列にあるものも含む）。                                                                                                        | 冪等でない副作用が二重に起きる。                   |
| `ResubmissionsCapped`              | ジョブが一つの出版を再投入する回数は、リスナーの方針の `abandon-after-attempts`（指定がなければ全体の値）まで。1 なら再投入しない。                                             | 回復しない出版を際限なく流し、上限の警報も遅れる。 |
| `NoResubmissionWhenAbandonOnFirst` | 方針の `abandon-after-attempts` が 1 のリスナーの出版を、停止で配信が処理中のまま残っても、ジョブが再投入しない。                                                               | 冪等キーを持たない外部システムを二重に呼ぶ。       |
| `OneLockedRun`                     | ロックの中の処理を、同時に 2 台が実行しない。                                                                                                                                   | 古い一覧で同じ出版を重ねて再投入する。             |
| `InFlightNeverMarkedStale`         | 古い出版を `FAILED` に戻す処理は、待ちの列にあるか実行中の配信の出版を `FAILED` に戻さない（更新が状態と日時を確かめることと、起動時の検査 `isInFlightStalenessLongerThanTwiceLockAtMostFor` の約束）。 | 処理中の出版がまた再投入の対象になる。             |

## 設定と期待する結果

時間の単位は任意で、定数は小さな整数にしてある。
結果が示すのは「実行が `lock-at-most-for` の半分より長い」のような値の大小関係であり、本番の分や秒の値ではない。
どの設定も、`in-flight-staleness` を起動時の検査が許す最小（`lock-at-most-for` の 2 倍 + 1）にしている。
期待する結果の括弧の中は、`TypeOK` のほかに検査する不変条件である。

| 設定                                  | 内容                                                                                                                                                                                     | 期待する結果                                                                    |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `documented.cfg`                      | 起動時の検査を通る設定と、`application.yaml` の注記が置く前提（リスナーの処理が `wait-age` に収まる、接続の待ち（`connection-timeout` で打ち切られる）が `wait-age` より短い、実行が `lock-at-most-for` より短い）。停止は 1 回 | pass（全不変条件）                                                              |
| `run-overruns-lock.cfg`               | `documented.cfg` で、実行が `lock-at-most-for` より長引き、2 台が同時に動く                                                                                                              | pass（`OneDeliveryAtATime`、`ResubmissionsCapped`、`InFlightNeverMarkedStale`。時間の予算と、状態を確かめる更新が守る） |
| `in-flight-fast-runs.cfg`             | 停止なし、各回の実行が時間の予算（`lock-at-most-for` の半分）のうちに出版へ届く                                                                                                          | pass（`InFlightNeverMarkedStale`）                                              |
| `in-flight-slow-runs.cfg`             | 停止なし、実行が時間の予算を過ぎてから出版へ届くことがあり、再投入が何回も遅れる                                                                                                         | pass（`InFlightNeverMarkedStale`）                                              |
| `listener-up-to-lock.cfg`             | 1 回の配信が `lock-at-most-for` まで続き、`wait-age` より長い。停止は 1 回                                                                                                               | pass（全不変条件）                                                              |
| `policy-abandon-on-first.cfg`         | `documented.cfg` で、リスナーの方針の `abandon-after-attempts` を 1 にする。停止は 1 回で、最初の配信が処理中のまま残りうる                                                              | pass（全不変条件と `NoResubmissionWhenAbandonOnFirst`）                         |
| `delivery-up-to-twice-lock.cfg`       | 停止なし、接続の待ちとリスナーの処理が、それぞれ `lock-at-most-for` まで続く（最初の配信の待ちは `wait-age` 未満）                                                                       | pass（全不変条件。起動時の検査が 1 倍なら `InFlightNeverMarkedStale` が破れる） |

## 切り分けの手がかり

- 時間を進める `Tick` を止める義務（`MustActNow`）が、コードの定期の実行と期限に合っているかを見る。
- `StaleMark` は 1 文の UPDATE で、状態と日時を更新と同じ時点で確かめる。
  `InFlightNeverMarkedStale` が破れたら、`StalePublications` の WHERE が `completion_date`、状態、`last_resubmission_date` のどれかを確かめなくなっていないかを見る（変異 `stale-mark-without-recheck`）。
- 停止のない設定では、出版の行が古くなる前に配信が終わるため、古い出版を `FAILED` に戻す処理は何も印を付けない。
  そこで `InFlightNeverMarkedStale` が破れたら、配信の待ちか処理の上限（`QueueMax`、`ListenerMax`）か `in-flight-staleness` の測り方を疑う。

## 変更がこの検証に関わるか

関わるファイルは `covered-files.txt` にあり、次のコマンドが `CHANGED` を出せば関わる。
コマンドは、差分を読む `git diff` と、確かめた後に `covered-files.txt` に書く行も出す。
`task formal-verify-sync` がすべての検証スキルでこのコマンドを流し、CI は Pull Request ごとに流す。

```bash
tooling/formal-verify/sync-check.sh .agents/skills/formal-verify-event-resubmission
```

`application.yaml` は `spring.modulith.events`（`completion-mode`、`staleness`、`resubmission`）、`spring.task.execution`、`spring.task.scheduling`、`spring.threads.virtual`、`event-publication.resubmission` の節だけ、`build.gradle` は `springModulithVersion`、ShedLock、Spring Boot の版だけが関わる。
`covered-files.txt` はその節と行を見る（まだ書かれていない `spring.task.scheduling` を拾うため、`spring.task` と `spring.threads` は全体を見る）。
`spring.modulith.events.staleness` の閾値を書くと起動に失敗する（`EventPublicationResubmissionConfig.StalenessMonitorProperties`）。
この検査を外して閾値を書くと、組み込みの Staleness Monitor がロックの外で動き、モデルにない経路ができる。
`spring.threads.virtual.enabled` のとき Spring Boot が使う `SimpleAsyncTaskScheduler` は、fixed delay のタスクを一つのスレッドで順に動かすため、同じインスタンスの再投入のジョブの回は重ならない。
スケジューラを変えて回が重なるようになったら、モデルの `ThreadFree` を直す。

## 対応表

モデルは `model/EventResubmission.tla` にある。
各アクションはコードの一つの SQL の文か、メモリの中の一つの判断である。

| アクション    | コード                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RunStart`    | スケジューラのスレッドが空くと、`EventPublicationResubmitter.resubmitOnce` が `now` を取り、`FailedPublicationSweep.tryOnce` の `executeWithLock` → ShedLock の `JooqStorageAccessor.updateRecord`（`lock_until <= now` の UPDATE、DB の時刻）                                                                                                                                                                                                                                                                                                    |
| `StaleMark`   | ロックの中で `FailedPublicationSweep` が呼ぶ `StalePublications.markFailed`。1 文の UPDATE（`completion_date IS NULL` で、`PUBLISHED` は `coalesce(last_resubmission_date, publication_date) < now - wait-age`、`PROCESSING` と `RESUBMITTED` は `< now - in-flight-staleness`）。状態と日時を更新と同じ時点で確かめる。`now` は UPDATE を呼ぶ時刻である |
| `RunRead`     | 同じロックの中で、`FailedEventPublications.resubmit` → `findFailedPublications`（`status = 'FAILED'` の SELECT）。一覧はその回の間古いまま使う                                                                                                                                                                                                                                                                                                                                                                                                    |
| `RunFinish`   | `withFilter` の述語（`EventPublicationResubmitter.dueAt` の時間の予算と `ResubmissionPolicies.isDue`、`FailedPublicationSweep` の `max-per-run`）、`markResubmitted`（`status != 'RESUBMITTED'` の UPDATE）と配信、ShedLock の `unlock`（`max(locked_at + lockAtLeastFor, now)`、`locked_by` が自分のとき）                                                                                                                                                                                                                                       |
| `ExecStart`   | `CompletionRegisteringMethodInterceptor` → `markProcessing`。配信は `spring.task.execution` の executor で始まり、DB の接続を待つ                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `ExecSucceed` | `markCompleted`（archive への写しと削除）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `ExecFail`    | `markFailed` → `markFailedOrAbandoned`。`AbandonPolicies` が、`ResubmissionPolicies.shouldAbandon`（`AbandonPolicy` の bean）で、渡された出版の `getCompletionAttempts()`（配信の `seen`。最初の配信は 1、再投入は `RunRead` で読んだ値）をリスナーの方針の `abandon-after-attempts`（`PolicyAbandon`。指定がなければ全体の値で、既定の `ResubmissionProperties.shouldAbandon` と同じ判断）と比べ、それ以上なら `markAbandoned`（archive へ `ABANDONED` で写して削除。状態を確かめない）、未満なら `markFailed`（`status != 'FAILED'` の UPDATE） |
| `Crash`       | インスタンスの停止。ロックの行は `lock_until` まで残り、そのインスタンスの回（古い出版を `FAILED` に戻す処理を含む）と配信は印を付けずに消える                                                                                                                                                                                                                                                                                                                                                                                                    |
| `Restart`     | 再起動。再投入の最初の回は `initialDelay` = `interval` の後                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `Tick`        | 時間を 1 進める。定期の実行の時刻と、実行（古い出版を `FAILED` に戻す処理を含む）と配信の期限に来た操作が先に動く                                                                                                                                                                                                                                                                                                                                                                                                                                 |

定数のうち、`Interval`、`LockAtMostFor`、`WaitAge`、`Multiplier`、`MaxWait`、`MaxResubmissions`（全体の `abandon-after-attempts`）、`PolicyAbandon`（リスナーの方針の `abandon-after-attempts`。指定がなければ全体の値）、`InFlightStaleness` は設定値で、モデルの `ASSUME` が起動時の検査（`Properties` の `@AssertTrue`、`PeriodicLockTiming` の `@AssertTrue`、`AbandonProperties` の `@Min(2)`、`Policy` の `@Min(1)`、方針の値を全体の値より小さくする `ResubmissionPolicies` の検査）と同じ条件を課す。
`MaxDue` は `ResubmissionPolicies.maxResubmissions` で、`isDue` が再投入する回数の上限である。
Spring Modulith が最初の配信と 1 回目の再投入の失敗に同じ 1 を渡すため、`PolicyAbandon` が 1 なら 0、2 以上なら同じ値になる。
`QueueMax <= LockAtMostFor` と `ListenerMax <= LockAtMostFor` は検査でなく前提で、ADR-079 が置いている。
最初の配信の接続の待ちが `wait-age` を超えると、`PUBLISHED` の出版を処理中に `FAILED` に戻しうる。
`application.yaml` の注記が既知としてリスナーの冪等性に頼っているため、どの設定も `QueueMax < WaitAge` にしている。
`ListenerMax`、`QueueMax`、`RunMax` は設定ではなく、動いているシステムの時間の上限である。

## 変異

変異は `model/mutants.toml` にあり、各項目の `change` が写すコードの退行である。
`startup-check-too-weak` は起動時の検査を緩める退行なので、対照は `control_overrides` で検査が受け付ける `in-flight-staleness` を使う。
この変異は、古い出版を `FAILED` に戻す処理をロックの中に移した後も、起動時の検査を 1 倍に緩めると処理中の出版を `FAILED` に戻すことを示す。
`lock-ignores-expiry` は `OneLockedRun` を破り、ロックが 2 台の回を並べないことを示す。
古い出版を `FAILED` に戻す更新は状態と日時を確かめるため、ロックが切れても `InFlightNeverMarkedStale` を守る。
`stale-mark-without-recheck` は、古い行を読んでから、状態も日時も確かめない更新で `FAILED` にする退行（Spring Modulith の `markStalePublicationsFailed`）で、モデルの 1 つの `StaleMark` を、読む `StaleFind` と確かめずに印を付ける `StaleMark` に分ける。
Java では `StalePublicationsTest` が、更新の条件（完了の日時、状態、最後の再投入の時刻）を確かめる。
古い出版を `FAILED` に戻す処理がロックの外へ戻る退行は、更新が単独で正しいため、モデルの不変条件を破らない。
Java では `EventPublicationResubmitterStalenessTest` の `stalePublicationsAreMarkedFailedOnlyWhileTheJobHoldsTheLock` が、ロックを取れなかった回が古い出版に触れないことを確かめる。
`in-flight-by-wait-age` は、`StalePublications.markFailed` が処理中の出版も `wait-age` で比べる退行で、`wait-age` より長い配信（`listener-up-to-lock.cfg`）を処理中のまま `FAILED` に戻す。
`staleness-from-publication-date-in-fast-runs` は、`staleness-from-publication-date` と同じ退行を `in-flight-fast-runs.cfg` に当てる。
`in-flight-fast-runs.cfg` は `in-flight-slow-runs.cfg` と実行の上限の `RunMax`（1 と 2）だけが違い、その振る舞いは `in-flight-slow-runs.cfg` の振る舞いに含まれる。
そのため `in-flight-slow-runs.cfg` が通れば `in-flight-fast-runs.cfg` も通り、この設定だけが捕まえる退行はない。
`policy-one-resubmits-once` は、`abandon-after-attempts: 1` のリスナーにも 1 回の再投入を許す退行で、停止で処理中のまま残った最初の配信を、古い出版として `FAILED` に戻した後にジョブが再投入する。
Java では `ResubmissionPoliciesTest` の `abandonAndDueFollowListenerLimit` と、`EventPublicationResubmitterAbandonPolicyTest` の `restoredPublicationIsResubmittedOnlyByHand` が捕まえる。

## 範囲と前提

検査の範囲は次のとおりで、これを超える保証はない。

- 出版は一つ、インスタンスは 2 台、停止は設定ごとの `MaxCrashes`（0 回か 1 回）、全体の再投入の上限は 2 回、リスナーの方針の上限は 2 回か 1 回、時間は `Horizon` まで。
  出版は一つなので、リスナーの方針は一つの出版の `PolicyAbandon` で表し、方針の違うリスナーの出版が並ぶ場合は扱わない。
- DB の時刻とインスタンスの時計は一つの時計とみなす。
  時計のずれは扱わない。
- 古い出版を `FAILED` に戻す処理は、ロックを取った回の中の 1 つの `StaleMark` である。
  その回の期限（`RunMax`）までのどの時刻でもよい。
  `PUBLISHED` と、`PROCESSING` と `RESUBMITTED` の閾値の違いは、1 つの出版の状態で選ぶことで写す。
- 組み込みの Staleness Monitor は、閾値を書くと起動に失敗するため（`StalenessMonitorProperties`）、モデルにない。
- 手での 1 回の再投入（`EventPublicationResubmitOnce`）は扱わない。
  同じロックを取る運用者の入口で、ロックの中で古い出版を `FAILED` に戻してから、待ち時間と回数の上限を見ずに再投入する。
- `ResubmissionTracker` の数え方とメトリクス、上限到達の ERROR と上限を超えた `FAILED` の件数の ERROR のログは扱わない。
- `ABANDONED` は、`ARCHIVED` と同じく行が未完了の表から消えた終端の状態として扱う。
  `ResubmissionsCapped` は、`ABANDONED` にする判断を外しても `ResubmissionPolicies.isDue` の回数の条件だけで守られる。
  失敗を記録しない試行（停止の後に古い出版として `FAILED` に戻した出版）で上限を超えて `FAILED` に戻った出版は、`AbandonPolicy` が呼ばれないためである（変異 `is-due-ignores-cap`）。
  古い一覧から再投入した出版は、渡される回数が行の回数より小さく、失敗しても `ABANDONED` にならずに `FAILED` に残りうる。
- 落ちたまま `PROCESSING` に残った出版は、最後の出版か再投入から `in-flight-staleness` まで回復しない。
- `ModuleRoleTransactionManager` のトランザクションごとのロールの切り替えは、ロックと状態の順序を変えないため扱わない。

## 既知の発見

今のコードで破れる約束はない。

直った発見は次のとおり。

- Spring Modulith 2.1.1 では、古い出版を `FAILED` に戻す処理が `publication_date` から測るため、再投入が遅れた出版を処理中のまま `FAILED` に戻し、リスナーが同時に二つ動く経路があった。
  2.1.2 に上げ、起動時の検査を `in-flight-staleness` > 2 × `lock-at-most-for` に置き換えて直した（PR #497）。
  変異 `staleness-from-publication-date` がこの退行を捕まえる。
- 組み込みの Staleness Monitor を全インスタンスでロックの外で動かしていたときは、回が長引かなくても、古い出版を読んだ後に別のインスタンスが再投入した出版を処理中のまま `FAILED` に戻し、リスナーが同時に二つ動く経路があった（#556 より前の `late-stale-mark` の設定と、`late-stale-mark-long-listener`）。
  古い出版を `FAILED` に戻す処理を再投入のロックの中に移して狭めた（#556）。
- ロックの中でも、回が `lock-at-most-for` を超えて止まりロックが切れると、`markStalePublicationsFailed` が読んだ一覧の行を状態も日時も確かめずに `FAILED` にし、別のインスタンスが再投入した配信の出版を `FAILED` に戻した（`run-overruns-lock-stale-mark.cfg` の `InFlightNeverMarkedStale`）。
  さらに配信が方針の待ち時間より長く続くと、同じ出版のリスナーが同時に二つ動いた（`run-overruns-lock-long-listener.cfg` の `OneDeliveryAtATime`）。
  読んでから更新する 2 つの手順を、状態と日時を確かめる 1 文の UPDATE（`StalePublications`）に替えて直した（#740）。
  2 つの設定は消し、`run-overruns-lock.cfg` が `InFlightNeverMarkedStale` を検査する。
  変異 `stale-mark-without-recheck` がこの退行を捕まえる。

## 同期の記録

同期コミット：`883edd43e8b42c274adb1aff221fdb1412812852`（main。参照業務機能を消す Pull Request の土台）

参照業務機能を消す変更（ADR-151）の `application.yaml` の `event-publication.resubmission` の差分を読んだ。
消したのは決済のリスナーの方針 `payment`（`multiplier` が 2、`max-wait` が PT1H、`abandon-after-attempts` なし）で、`default` と同じ値だった。
残る方針は `default` だけで、モデルの設定の `Multiplier`、`MaxWait`、`PolicyAbandon` の範囲は変わらない。
本番のリスナーは無くなり、方針を選ぶ `@ResubmissionPolicy` もテストのコードにだけ残る。
ほかの関わるファイルと、Spring Boot、Spring Modulith、ShedLock の版は変わっていない。
`check.sh` の 7 つの設定は通り、`mutants.py` の 10 の変異はすべて捕まった。
モデルと設定は変えていない。

前の同期（`c5002fc926cc6b4c40e7591becdb9584f56844f3`）

前の同期コミット（`9787a47d276a18204556ae7224ecf9401818d74a`）からの関わるファイルの変更を読み、`covered-files.txt` に今の内容のハッシュを書いた。
#899 が、関わるファイルの `@SuppressWarnings` と、その理由のコメントを消した。差分は注釈とコメントだけで、コードの振る舞いは変わらず、モデルと設定は変えていない。
`EventPublicationResubmissionConfig` の変更（#883）は `@SuppressWarnings` の追加だけで、`application.yaml` の変更（#867）はコメントだけである。
`build.gradle` の変更（#883、#842、リリースの版）は Spotless、PMD、springdoc、AWS SDK、テストの heap の版と設定で、Spring Boot 4.2.0、Spring Modulith 2.2.0、ShedLock 7.11.0 は変わらないため、ライブラリは読み直していない。
モデルと設定は変えていない。

前の同期（`f5ef3cf0937c45060d56e15451b18f71b414eef8`）

前の同期コミット（`8dea10562e6fc5dcf2bf3e7e0ef1361c4d39e211`）からの main の変更のうち、関わる節に触れるものを読み、「変更がこの検証に関わるか」のファイルと対応表がモデルと一致することを確かめた。モデルと設定は変えていない。
- #762（#740 の squash merge）：`StalePublications` の 1 文の UPDATE は、前の同期で確かめたコードと同じである。
- #794：`concurrency-limit` を外し、`max-per-run` を 100 から 2 にした。配信の待ちは DB の接続（`QueueMax`）だけになり、モデルは前から接続の待ちとして写している。`max-per-run` は定数に持たず、一覧の長さの上限は検査の範囲に影響しない。接続を取れずにリスナーが始まらない経路は、モデルにない（#795）。
- #810：`LockConfig`（`REQUIRES_NEW` の jOOQ の provider、DB の時刻、ロック名 `LOCK_NAME` は変わらない）、`PeriodicLockTiming`（`lockAtLeastFor` = `interval / 2`、上限 > 間隔の `@AssertTrue`）、`Properties.runBudget`（`lockAtMostFor / 2`）、`Scheduling` の `@Scheduled`（`fixedDelay` と `initialDelay` は `interval`）、`ResubmitOnceConfig` は、移しただけでモデルの行と一致する。
- #760 と #766：冪等性キーの掃除は同じ `LockingTaskExecutor` を別のロック名（`idempotency-key-purge`）で使い、archive の保持期限の削除はロックを使わず archive だけを消す。どちらも再投入のロックの行と `event_publication` の行に触れず、`@Scheduled` のタスクが増えても、仮想スレッドの `SimpleAsyncTaskScheduler` は `spring.task.scheduling` の上限を持たないため、再投入のジョブの回は重ならない（`ThreadFree`）。
- `ResubmissionOptionsLearningTest` は、古い出版を `FAILED` に戻す Spring Modulith の学習テストを、使わなくなったため消した。残りの学習テスト（`resubmit` と `AbandonPolicy`）は同じ。
- `build.gradle` の変更（jOOQ 3.21.10、error_prone 2.53.0、AWS SDK 2.59.4、テストの依存）と `application.yaml` の変更（セッション、観測、冪等性キーと archive の節）は、関わる節に触れない。Spring Boot 4.2.0、Spring Modulith 2.2.0、ShedLock 7.11.0 は変わらないため、ライブラリは読み直していない。
`check.sh` の全設定が期待どおりで、`mutants.py` の全変異が `caught` であることを確かめた。

前の同期（`8dea10562e6fc5dcf2bf3e7e0ef1361c4d39e211`、#740 の Pull Request の土台）

#740 の Pull Request のコード（古い出版を `FAILED` に戻す処理を、`StalePublications` の 1 文の UPDATE に替えた後）で、「変更がこの検証に関わるか」のファイルと対応表がモデルと一致することを確かめ、`StaleFind` と `StaleMark` を 1 つの `StaleMark` にし、既知の発見 1 と 2 と 2 つの設定を消し、変異 `stale-mark-without-recheck` を足した。
前の同期コミット（`648c83ddf1709bb64b0e1c3ff368ddd5bf796754`）からの main の変更のうち、関わる節に触れるのは #747（#741 の squash merge）だけで、#741 の Pull Request のコードは前の同期で確かめ済みである。
読んだライブラリは、Spring Modulith 2.2.0 の `DefaultEventPublicationRegistry.markFailed(Status, Staleness)`（`findByStatus` の後に `getLastPublicationDate()` が `now - 閾値` より前の出版を選ぶ）と `JdbcEventPublicationRepositoryV2`（`findByStatus` の `STATUS = ?` と、`markFailed` の `completion_date IS NULL` の更新）で、新しい UPDATE の条件はこの 2 つの選び方と同じである。

前の同期（`648c83ddf1709bb64b0e1c3ff368ddd5bf796754`、#741 の Pull Request の土台）

#741 の Pull Request のコード（方針ごとの `abandon-after-attempts`、`ResubmissionPolicies` の `AbandonPolicy` と `maxResubmissions`）で、「変更がこの検証に関わるか」のファイルと対応表がモデルと一致することを確かめ、`PolicyAbandon`、`MaxDue`、`NoResubmissionWhenAbandonOnFirst`、`policy-abandon-on-first.cfg`、変異 `policy-one-resubmits-once` を足した。
前の同期コミットからの main の変更は、#556 の squash merge（56361d77）、メールの依存と設定（#732）、テストの fork の数（#744）で、#556 の Pull Request のコードは前の同期で確かめ済み、他の二つは関わる節に触れない。
読んだライブラリは、Spring Modulith 2.2.0 の `AbandonPolicies`（利用者の `AbandonPolicy` を順に聞き、`ABANDON` と `RETAIN` で既定を飛ばす）と `EventPublicationAutoConfiguration.abandonPolicies`（`AbandonPolicy` の bean を `orderedStream` で集める）である。

前の同期（`34e927baf0ba528776da46f805d9f0d1e129f51f`、#556 の Pull Request の土台）では、#556 の Pull Request のコード（古い出版を `FAILED` に戻す処理を再投入のロックの中に移した後）で、「変更がこの検証に関わるか」のファイルと対応表がモデルと一致することを確かめた。
前の同期コミット（`91119568e0d323a37290e4474028c0c9c3a9b77a`）からの、`shared.eventresubmission` への移動、`FailedPublicationSweep` への集約、Spring Boot 4.2.0 への更新も読んだ。
読んだライブラリは、Spring Modulith 2.2.0 の `DefaultEventPublicationRegistry`（`markStalePublicationsFailed`、`markFailed(Status, Staleness)`、`processFailedPublications`、`markFailedOrAbandoned`）、`Staleness`、`StalenessProperties`、`StalenessMonitorConfiguration`、`EventPublicationAutoConfiguration`、`JdbcEventPublicationRepositoryV2`（行の読み出しで型を読めないイベントを落とすこと）、ShedLock 7.11.0 の `DefaultLockingTaskExecutor`、Spring Framework 7.1.0 の `SimpleAsyncTaskScheduler`、Spring Boot 4.2.0 の `DefaultTaskSchedulerConfiguration` と `TaskSchedulingConfigurations` である。
前の同期で読んだ ShedLock 7.11.0 の `JooqStorageAccessor`、Spring Modulith 2.2.0 の `AbandonPolicies`、`ResubmissionProperties`、`DefaultEventPublication`、`JdbcEventPublicationRepositoryV2` の `markFailed`、`markResubmitted`、`markAbandoned`、`CompletionRegisteringAdvisor`、`PersistentApplicationEventMulticaster`、`ResubmissionOptions` は版が変わっていないため、読み直していない。

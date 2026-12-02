------------------------- MODULE IdempotencyKey -------------------------
(***************************************************************************)
(* Requests that carry the same Idempotency-Key, and the periodic purge of *)
(* expired keys, run against one row of the module's t_idempotency_key     *)
(* under PostgreSQL READ COMMITTED (ADR-126).                              *)
(* The request path is JooqIdempotency.execute: IdempotencyKeyWriter      *)
(* .claim, the business operation, IdempotencyKeyWriter.saveResult, then   *)
(* the commit of the CommandHandler's transaction. The purge is            *)
(* IdempotencyKeyPurge through IdempotencyKeyWriter.deleteMatching.        *)
(* One scoped key (tenant, user, key) is one row, because                  *)
(* uk_t_idempotency_key is unique on that triple. p is the payload hash.   *)
(*                                                                         *)
(* PostgreSQL behavior that the model relies on:                           *)
(*  - INSERT ... ON CONFLICT DO UPDATE ... WHERE waits for an open         *)
(*    transaction that wrote the same unique key (an insert, an update, or *)
(*    a delete of it), then looks at the committed row again.              *)
(*  - When the conflicting row exists, DO UPDATE locks it. The lock stays  *)
(*    when the WHERE is false and nothing is updated, and it is held until *)
(*    the transaction ends (INSERT docs: all rows will be locked when the  *)
(*    ON CONFLICT DO UPDATE action is taken). The model lets a 0-row claim *)
(*    release it at Select, earlier than the handler's commit, which only  *)
(*    allows more interleavings than PostgreSQL does.                      *)
(*  - SELECT ... FOR UPDATE SKIP LOCKED skips a locked row, and checks     *)
(*    the WHERE again on the newest committed version of a row that        *)
(*    another transaction updated and committed (EvalPlanQual).            *)
(*  - A wait can end with lock_timeout (55P03), which claim turns into     *)
(*    ConflictException (IDEMPOTENCY_IN_PROGRESS).                         *)
(*                                                                         *)
(* A purge run holds no ShedLock lock here. Runs may overlap in any order, *)
(* the worst case of a run that outlasts lock-at-most-for. The lock itself *)
(* is checked by formal-verify-event-resubmission.                         *)
(*                                                                         *)
(* Time is one clock that every instance shares. Each request reads the    *)
(* clock once, before claim (Instant.now(clock)), and the purge reads it   *)
(* once per run, so both can use a time older than the statement's time.   *)
(* Clock skew between instances is not modeled.                            *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Reqs, Purgers, Payloads, TTL, MaxTime

ASSUME Reqs \subseteq 1..9 /\ Purgers \subseteq 1..9 /\ Purgers # {} /\ TTL \in Nat \ {0} /\ MaxTime \in Nat /\ MaxTime >= TTL /\ Payloads # {} /\ 0 \notin Payloads

VARIABLES
  clock,   \* shared wall clock
  row,     \* committed t_idempotency_key row for the key
  pend,    \* uncommitted write or lock on that row: holder, kind, new values
  req,     \* each request: program counter, payload, clock it read, outcome
  purge,   \* each purge run: program counter, clock it read
  execLog, \* every committed business operation
  delLog   \* every committed purge DELETE

vars == <<clock, row, pend, req, purge, execLog, delLog>>

NoHolder == 0       \* no open transaction holds the row
PurgeHolder(k) == 100 + k  \* purge run k; requests are numbered from 1

NoRow == [on |-> FALSE, p |-> 0, exp |-> 0, ex |-> 0]
NoPend == [h |-> NoHolder, kind |-> "none", p |-> 0, exp |-> 0, ex |-> 0]

Outcomes == {"none", "executed", "replayed", "mismatch", "in-progress",
             "op-failed", "no-row", "no-result"}

Init ==
  /\ clock = 0
  /\ row = NoRow
  /\ pend = NoPend
  /\ req = [i \in Reqs |-> [pc |-> "new", p |-> 0, now |-> 0, at |-> 0,
                            out |-> "none", saw |-> NoRow]]
  /\ purge = [k \in Purgers |-> [pc |-> "idle", now |-> 0]]
  /\ execLog = {}
  /\ delLog = {}

Tick ==
  /\ clock < MaxTime
  /\ clock' = clock + 1
  /\ UNCHANGED <<row, pend, req, purge, execLog, delLog>>

Finish(i, out) == req' = [req EXCEPT ![i].pc = "done", ![i].out = out]

\* Instant.now(clock) in JooqIdempotency.execute, and the payload hash.
Start(i) ==
  /\ req[i].pc = "new"
  /\ \E p \in Payloads :
       req' = [req EXCEPT ![i].pc = "claim", ![i].p = p, ![i].now = clock]
  /\ UNCHANGED <<clock, row, pend, purge, execLog, delLog>>

\* claim: no row, so the INSERT adds one.
ClaimInsert(i) ==
  /\ req[i].pc = "claim"
  /\ pend.h = NoHolder
  /\ ~row.on
  /\ pend' = [h |-> i, kind |-> "ins", p |-> req[i].p,
              exp |-> req[i].now + TTL, ex |-> 0]
  /\ req' = [req EXCEPT ![i].pc = "operate", ![i].at = clock]
  /\ UNCHANGED <<clock, row, purge, execLog, delLog>>

\* claim: the row is expired, so DO UPDATE takes it again as a new key.
ClaimRecreate(i) ==
  /\ req[i].pc = "claim"
  /\ pend.h = NoHolder
  /\ row.on
  /\ row.exp <= req[i].now
  /\ pend' = [h |-> i, kind |-> "upd", p |-> req[i].p,
              exp |-> req[i].now + TTL, ex |-> 0]
  /\ req' = [req EXCEPT ![i].pc = "operate", ![i].at = clock]
  /\ UNCHANGED <<clock, row, purge, execLog, delLog>>

\* claim: the row is valid, so the WHERE is false, 0 rows, and the row stays locked.
ClaimLock(i) ==
  /\ req[i].pc = "claim"
  /\ pend.h = NoHolder
  /\ row.on
  /\ row.exp > req[i].now
  /\ pend' = [h |-> i, kind |-> "lock", p |-> row.p, exp |-> row.exp, ex |-> row.ex]
  /\ req' = [req EXCEPT ![i].pc = "select"]
  /\ UNCHANGED <<clock, row, purge, execLog, delLog>>

\* lock_timeout while another transaction holds the key: 409 in progress.
ClaimTimeout(i) ==
  /\ req[i].pc = "claim"
  /\ pend.h \notin {NoHolder, i}
  /\ Finish(i, "in-progress")
  /\ UNCHANGED <<clock, row, pend, purge, execLog, delLog>>

\* The business operation, then rollback when it throws.
OperateOk(i) ==
  /\ req[i].pc = "operate"
  /\ req' = [req EXCEPT ![i].pc = "save"]
  /\ UNCHANGED <<clock, row, pend, purge, execLog, delLog>>

OperateFail(i) ==
  /\ req[i].pc = "operate"
  /\ pend' = NoPend
  /\ Finish(i, "op-failed")
  /\ UNCHANGED <<clock, row, purge, execLog, delLog>>

\* saveResult: UPDATE of result_json in the same transaction.
Save(i) ==
  /\ req[i].pc = "save"
  /\ pend' = [pend EXCEPT !.ex = i]
  /\ req' = [req EXCEPT ![i].pc = "commit"]
  /\ UNCHANGED <<clock, row, purge, execLog, delLog>>

Commit(i) ==
  /\ req[i].pc = "commit"
  /\ row' = [on |-> TRUE, p |-> pend.p, exp |-> pend.exp, ex |-> pend.ex]
  /\ pend' = NoPend
  /\ execLog' = execLog \cup {[req |-> i, at |-> req[i].at, exp |-> pend.exp,
                               p |-> pend.p]}
  /\ Finish(i, "executed")
  /\ UNCHANGED <<clock, purge, delLog>>

\* SELECT payload_hash, result_json after 0 rows, then compare and return.
Select(i) ==
  /\ req[i].pc = "select"
  /\ pend' = IF pend.h = i THEN NoPend ELSE pend
  /\ req' = [req EXCEPT ![i].pc = "done", ![i].saw = row,
               ![i].out = IF ~row.on THEN "no-row"
                          ELSE IF row.p # req[i].p THEN "mismatch"
                          ELSE IF row.ex = 0 THEN "no-result"
                          ELSE "replayed"]
  /\ UNCHANGED <<clock, row, purge, execLog, delLog>>

\* Instant.now(clock) in IdempotencyKeyPurge.run.
PurgeStart(k) ==
  /\ purge[k].pc = "idle"
  /\ purge' = [purge EXCEPT ![k] = [pc |-> "select", now |-> clock]]
  /\ UNCHANGED <<clock, row, pend, req, execLog, delLog>>

\* SELECT ... WHERE expires_at <= now FOR UPDATE SKIP LOCKED.
PurgeSelect(k) ==
  /\ purge[k].pc = "select"
  /\ IF row.on /\ row.exp <= purge[k].now /\ pend.h = NoHolder
       THEN /\ pend' = [h |-> PurgeHolder(k), kind |-> "del", p |-> 0, exp |-> 0, ex |-> 0]
            /\ purge' = [purge EXCEPT ![k].pc = "commit"]
       ELSE /\ purge' = [purge EXCEPT ![k].pc = "idle"]
            /\ UNCHANGED pend
  /\ UNCHANGED <<clock, row, req, execLog, delLog>>

PurgeCommit(k) ==
  /\ purge[k].pc = "commit"
  /\ delLog' = delLog \cup {[exp |-> row.exp, at |-> clock, hit |-> row.on]}
  /\ row' = NoRow
  /\ pend' = IF pend.h = PurgeHolder(k) THEN NoPend ELSE pend
  /\ purge' = [purge EXCEPT ![k].pc = "idle"]
  /\ UNCHANGED <<clock, req, execLog>>

AllDone == \A i \in Reqs : req[i].pc = "done"

Next ==
  \/ Tick
  \/ \E i \in Reqs :
       \/ Start(i) \/ ClaimInsert(i) \/ ClaimRecreate(i) \/ ClaimLock(i)
       \/ ClaimTimeout(i) \/ OperateOk(i) \/ OperateFail(i) \/ Save(i)
       \/ Commit(i) \/ Select(i)
  \/ \E k \in Purgers : PurgeStart(k) \/ PurgeSelect(k) \/ PurgeCommit(k)
  \/ AllDone /\ clock = MaxTime /\ UNCHANGED vars

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ clock \in 0..MaxTime
  /\ row.on \in BOOLEAN
  /\ pend.kind \in {"none", "ins", "upd", "lock", "del"}
  /\ \A i \in Reqs : req[i].out \in Outcomes

(***************************************************************************)
(* Two business operations never commit for one key while the first key is *)
(* still valid. The claim that runs the later operation comes at or after  *)
(* the earlier key's expiry.                                               *)
(***************************************************************************)
AtMostOnce ==
  \A a, b \in execLog : a # b => (a.at >= b.exp \/ b.at >= a.exp)

(***************************************************************************)
(* A resend ends only as one of the outcomes the API defines. The row that *)
(* claim locked is still there when the resend reads it, and a committed   *)
(* row always has a Result.                                                *)
(***************************************************************************)
OnlyExpectedOutcomes ==
  \A i \in Reqs : req[i].out \notin {"no-row", "no-result"}

(***************************************************************************)
(* A resend gets the Result of an operation that committed for the same    *)
(* payload. A different payload gets the mismatch error and nothing else.  *)
(***************************************************************************)
ReplayMatches ==
  \A i \in Reqs :
    /\ req[i].out = "replayed" =>
         /\ req[i].saw.p = req[i].p
         /\ \E e \in execLog : e.req = req[i].saw.ex /\ e.p = req[i].p

(***************************************************************************)
(* The purge deletes only a row that has expired by the real clock.        *)
(***************************************************************************)
PurgeDeletesOnlyExpired == \A d \in delLog : d.hit => d.exp <= d.at

(***************************************************************************)
(* A purge run's DELETE always finds the row it chose. Overlapping runs,   *)
(* as when a run outlasts lock-at-most-for, never both select one row.     *)
(* Without SKIP LOCKED the second DELETE would match 0 rows: wasted work,  *)
(* not a wrong count, because the purged counter adds the rows deleted.    *)
(***************************************************************************)
PurgeDeleteFindsRow == \A d \in delLog : d.hit

(***************************************************************************)
(* Every request ends, whatever the other requests and the purge do. A     *)
(* request is never stuck at a lock wait, because ClaimTimeout is always   *)
(* possible while another transaction holds the key. Checked only by       *)
(* requests-terminate.cfg, which uses LiveSpec.                            *)
(***************************************************************************)
ReqStep == \E i \in Reqs :
  \/ Start(i) \/ ClaimInsert(i) \/ ClaimRecreate(i) \/ ClaimLock(i)
  \/ ClaimTimeout(i) \/ OperateOk(i) \/ OperateFail(i) \/ Save(i)
  \/ Commit(i) \/ Select(i)

LiveSpec == Spec /\ WF_vars(ReqStep) /\ WF_vars(Tick)

RequestsTerminate == <>AllDone

=========================================================================

---
type: ADR
title: 'ADR-126: GET と HEAD 以外のすべての業務の API に Idempotency-Key を必須にし、モジュールごとの表に Result を保存する'
description: 成功して応答を失った更新の再送が 409 になる問題を避けるため、テナントを選んだ後の業務の API のうち GET と HEAD 以外のすべての操作で Idempotency-Key を必須にし、キーと CommandHandler の Result をモジュールのスキーマの表へ業務の更新と同じトランザクションで保存する決定。ADR-013 の「冪等性」の節と Alternative 3 を改める。
tags: [adr, backend, api, idempotency, database]
---

# ADR-126: GET と HEAD 以外のすべての業務の API に Idempotency-Key を必須にし、モジュールごとの表に Result を保存する

## Status

Accepted

Amended by [ADR-153](ADR-153-allow-tenant-reselection-and-verify-expected-tenant-header.md)：テナントの選択が、選び直しでは 422 にならず 204 になること。

## Date

2026-11-25

## Context

[ADR-013](ADR-013-standardize-http-api-contracts.md) は、`Idempotency-Key` を回復困難な副作用の操作だけに要求すると決め、すべての POST に要求する案（Alternative 3）を退けた。
退けた前提は「安全に再実行できる操作には、キーの保存と掃除の実装が要らない」だった。
この前提は、今は成り立たない。

- 更新の操作は、成功して応答を失った後に再送すると、`lock_no` が進んでいるので 409 になる（注文の確定、取消、明細の変更）。
  注文の作成も、客先注文番号の一意索引で 409 になる。
  重複は起きないが、成功した操作が失敗に見えるので、安全に再実行できる操作とは言えない。
- 「回復困難な副作用の操作だけ」は、操作ごとの判断になり、機械で検査できない。
  一律にすれば、OpenAPI の Spectral の規則で付け忘れを止められる（[ADR-071](ADR-071-reinforce-learnings-into-five-layers.md) の、上の層を優先する方針）。
- ADR-013 は IETF の文書を失効した Internet-Draft としていたが、今は draft-ietf-httpapi-idempotency-key-header-08（2026-10-22 公開、2027-04-25 まで有効）が出ている。
  draft 2.5.2 は、キーを要求する操作の仕様を resource が公開することを求めており、一律のほうが公開する内容が単純になる。

`yokozi-jp/agent-software-factory` は、ADR 0040 で同じ問題を、キーの一律の必須化で解いている。
調べた事実と出典は [#310](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/310) にある。
`agent-software-factory` は対象を PATCH に限るが、このリポジトリは更新を PUT で行い、DELETE も `lock_no` を運ぶので、PUT と DELETE も対象にする。
キーの表は、テナントとモジュールのロールを分けた構成（[#363](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/363)）の上に作る。

Proposed の間に Decision を書き直した。
契約を #540 で実装したとき、除外を `operationId` の一覧から operation の印に変え、キーを `apiFetch` で付けない理由を足したためである。
サーバーを実装したとき、キーの組を主キーからユニークインデックスに変えた。
[ADR-127](ADR-127-derive-problem-types-from-failure-reasons.md) が problem type の作り方を決めたので、失敗の表現の type をその形に合わせた。
Pull Request #742 のレビューを受けて、次を足した。
キーの表の文がテナントを RLS に任せず自分で書くこと、重なったヘッダーの扱い、Controller がキーを受ける形、ペイロードのハッシュが配備をまたぐときの扱い、代表データの reset がキーの表を消す理由である。
Pull Request #754 のレビューを受けて、`tenancy` のキーの表に RLS と既定値を付けない理由、期限切れの行を 1 つの文で消すこと、reset が残して古い Result を返しうることを明確にした（reset の対象は変えていない）。
掃除のジョブとクライアントの再試行を実装したとき、ジョブがテナントを `tenancy.m_tenant` から読んで束縛すること、1 つの DELETE の行に上限を置くこと、キーを送らない操作を自動で再試行しないことを足した。
`tenancy` のキーの表は、上限があるので 1 つの文でなく、テナントごとに回さない DELETE の繰り返しで消す。
Orval が必須のヘッダーのパラメータを mutation の変数に入れることと、キーの `INSERT` の `55P03` を処理中の 409 にできることは、実装で確かめたので Neutral から外した。

## Decision

### 対象

テナントを選んだ後の業務の API のうち、GET と HEAD 以外のすべての操作（POST、PUT、PATCH、DELETE）で `Idempotency-Key` を必須にする。

次の経路は対象にしない。

- Spring Security のログインとログアウトなど、OpenAPI の契約の外にある経路。
- テナントを選ぶ前の操作（テナントの選択）。
  キーの組が `tenant_public_id` から始まり、テナントが決まる前は表に書けないためである。
  テナントの選択は、成功して応答を失うと、再送が 422（選択済み）か、セッション ID が変わった後の 401 になる。
  この問題は残り、Negative に書く。
  招待の受け入れは、API が存在しないので、ここでは決めない。
- 非同期のリスナーなど、HTTP の要求でない書き手。
  今の配信保証と冪等性の規約（`docs/integration/async-ordering-and-idempotency.md`）のままにする。

### ヘッダー

- 値は Structured Field の String（引用符付き）で、中身は UUID に限る（draft 2.1、2.2）。
  例：`Idempotency-Key: "<UUID>"`。
  引用符のない値と UUID でない値は、形式の誤りとして 400 にする。
- キーがないときも 400 にする（draft 2.7）。
- ヘッダーの行が 2 つ以上あれば、値が同じでも形式の誤りにする。
  RFC 9110 5.3 では、行を `,` でつないだ一覧と同じ意味になり、1 つの String ではないためである。
- キーはクライアントが利用者の操作ごとに採番する。キーを払い出す API を作らない。
- 利用者がエラーの通知を見て押し直したときは、新しい操作として新しいキーを採る。
  同じキーで送るのは、クライアントの自動の再試行だけにする。

### 保存先

- 書き込みの API を持つモジュールのスキーマに、キーの表を 1 つずつ置く。
  共有のスキーマに置くと、すべてのモジュールのロールに別のスキーマの権限を与えることになるためである。
- `(tenant_public_id, 利用者の ID, キー)` の組にユニークインデックスを張る。
  主キーは、複合主キーを使わない規約（[ADR-112](ADR-112-forbid-composite-primary-keys.md)）に従い、サロゲートキーにする。
  利用者の ID は、[ADR-096](ADR-096-require-app-user-principal-for-audit-columns.md) の `AppUserPrincipal` の値を使う。
- 列は、ペイロードのハッシュ、保存した Result、期限を持つ。
- RLS（`ENABLE` と `FORCE`）で別のテナントの行を隠し、自分のモジュールのロールだけに権限を与える。
  別の利用者の行は、このユニークインデックスで分ける。
  例外として、`tenancy` のキーの表には RLS も `tenant_public_id` の既定値も付けない。
  [ADR-107](ADR-107-isolate-tenants-with-rls-set-per-transaction.md) は、RLS の外の表をスキーマの単位で決めている。
  この表だけに RLS を付けると、changeset とカタログの検査（S1 から S5、K1）に表の単位の例外が要る。
  RLS がなければ、期限切れの行は 1 つの文で全テナント分を消せる。
- キーの表の文は、`tenant_public_id` を `TenantContext` のテナントで書き、読み書きの条件に入れる。
  RLS は重ねた守りにし、RLS のない `tenancy` のキーの表でも、同じ文で別のテナントの行に当たらないようにする。
- 業務の更新と同じトランザクションに書くので、業務の結果とキーの記録は、一緒に commit されるか一緒に rollback される。
  Servlet の Filter や `HandlerInterceptor` など、トランザクションの外の層には置かない。

### 処理の流れ

`shared` の共通の処理を、CommandHandler のトランザクションの中で呼ぶ。

1. キーを `INSERT ... ON CONFLICT (キーの組) DO UPDATE ... WHERE 期限 <= 現在` する。
   期限切れで、まだ消えていない行は、この `UPDATE` で新しいキーとして取り直す。
   現在は `Clock` の `Instant` を渡す。
2. 行が入ったか更新されたときだけ業務を実行し、Result を保存する。
3. 0 行だったら、有効な行が既にある。ペイロードのハッシュが同じなら保存した Result を返し、違えば 400 にする。

- 同じキーの 2 つ目の要求は、キーの `INSERT` の一意索引で 1 つ目の終わりを待つ。
  1 つ目が commit すれば `INSERT` は 0 件になって保存した Result を読み、rollback すれば自分で入る。
- ペイロードのハッシュは、操作の名前と Command から作る。
  Command は、パスとクエリの値と本文の値を含む。
  トランザクションの中に届くのは本文のバイト列でなく Command なので、draft 2.4 が認める「選んだ要素のチェックサム」にあたる。
  パスの値だけ、またはクエリの値だけが違う再送も、ペイロードの不一致になる。
- 保存するのは HTTP の応答でなく CommandHandler の Result にする。
  HTTP の状態コードとヘッダーは Controller が Result から作る（[ADR-050](ADR-050-define-backend-class-roles-and-naming.md)）。
  注文の作成は本文のない 201 で、`Location` に意味がある。
  Result を保存すれば、Controller が 1 回目と同じ 201 と `Location` を作り直せる。
  返し直しを示すヘッダーは付けない。
- CommandHandler が例外で終わったら rollback し、キーの行を残さない。
  業務の失敗（422 など）を直して同じキーで送ると、もう一度処理される。
  CommandHandler が commit した後に、Controller の応答が失敗しても、キーの行は残る。
  これが、応答を失った再送に保存した Result を返す場面である。
- 再送も、認可は毎回通る。
  操作が自分の権限を外した後の再送は、保存した Result でなく 403 になる。
- 保存した Result は、24 時間の間に配備をまたいで読み直す。
  Result の型を変えるときは、24 時間は古い形を読めるようにする。
- ペイロードのハッシュは、操作の名前（`*_pgm_cd`）と Command の JSON の形で決まる。
  配備でどちらかが変わると、配備をまたいで 24 時間のうちに届いた再送は、ペイロードの不一致の 400 になる。
  Command の形の変更も、Result の型と同じ 24 時間の互換性の規則に従う。
  component を足す、消す、名前か順を変える変更は、前の配備で受けた要求の再送をその間 400 にするので、その 400 を許せない操作では避ける。
- キーの `INSERT` のロック待ちが [ADR-055](ADR-055-set-db-time-limits-per-connection.md) の `lock_timeout` で切れたときだけ、処理中の 409 と `Retry-After` を返す。
  業務の更新のロック待ちは、今の `ConflictException`（`lock_no` の競合）のままにする。
- 外への副作用は今のまま、イベントの出版の表を通す。
  キーは exactly once を保証しないので、一意索引、`lock_no`、決済代行への注文 ID のキーは残す（ADR-013 の規約のまま）。

### 保存期間と掃除

- 保存期間は 24 時間とし、docs と OpenAPI に公開する（draft 2.3、2.5.2）。
- 期限切れの行は、[ADR-079](ADR-079-resubmit-failed-event-publications-periodically-with-shedlock.md) と同じ ShedLock の形の定期のジョブで消す。
  ロックの表と provider は ADR-079 のものを共有し、ロックの名前で分ける。
  RLS のスキーマのキーの表は、`tenancy.m_tenant` のテナントを 1 つずつ `TenantContext` に束縛し、そのモジュールのロールのトランザクションで、テナントごとに消す。
  ジョブにはセッションもイベントもないので、[ADR-105](ADR-105-bind-tenant-to-request-and-event-context.md) の `TenantContext.call` の許可先に入れる。
  `tenancy` のキーの表は、RLS がなくテナントを設定しないので、テナントごとに回さず、`tenancy` のロールで全テナントの行を消す。
- 1 つの DELETE で消す行に上限を置き、トランザクションを短く保つ。消し残しは同じ回で繰り返し消す。
  消す行は `SELECT ... FOR UPDATE SKIP LOCKED` で選び、要求が取り直している行を消さない。
- 期限を過ぎて、まだ消えていない行は無いものとして扱い、同じキーは新しいキーとして受ける。
  取り直した行は、作成のカラムも取り直した操作の値にし、新しいキーを表すようにする。
- ローカルとテストの代表データの reset は、`product` と `ordering` のキーの表も消す。
  消した注文の作成を、同じキーの再送で返し直さないためである。
  reset は RLS のスキーマの表をテナントごとに消すので、`tenancy` のキーの表は残る。
  seed の実行が外した所属を入れ直すと、取り外しの古いキーの再送は古い Result を返しうるが、ローカルとテストに限るので許す。

### 失敗の表現

次の problem type を、モジュールによらない problem として `CommonProblem` に足す。
type と `title` のキーは [ADR-127](ADR-127-derive-problem-types-from-failure-reasons.md) の作り方で決まる。
処理中の 409 は、`ConflictException` の種類の 1 つにし、`lock_no` の競合と別の `type` にする。
ログの `problem.type` と `conflict.kind` は、ほかの 409 と同じく ADR-127 のとおり付ける。

- キーがない：400、`/problems/idempotency-key-missing`。
- キーの形式の誤り：400、`/problems/idempotency-key-invalid`。
- ペイロードの不一致：400、`/problems/idempotency-key-payload-mismatch`。
- 同じキーの処理中：409、`/problems/idempotency-key-in-progress`。`Retry-After` を付ける。

ペイロードの不一致は、draft 2.7 が SHOULD とする 422 でなく 400 にする。
422 は、[ADR-062](ADR-062-map-business-exceptions-to-404-409-422.md) で業務規則の違反に使っている。
再送の不一致は、利用者の入力でなくクライアントの実装の誤りなので、業務規則の違反と状態コードを分ける。
クライアントは [ADR-013](ADR-013-standardize-http-api-contracts.md) のとおり `type` で分岐する。
処理中の 409（自動で再試行する）と `lock_no` の競合の 409（再試行しない）も、`type` で分ける。

### OpenAPI と検査

- OpenAPI の共通の components に、必須のヘッダーのパラメータと、上の 4 つのエラー応答を置く。
- Controller は、パス変数の次の注釈のない引数で `IdempotencyKey` を受ける。
  ヘッダーからキーを作る resolver が、ないキーと形式の誤りを 400 にする。
  Spring MVC は引数を宣言の順に解決するので、本文より前に置けば、キーの誤りが本文の検証の 400 に隠れない。
  springdoc はこの引数を契約に出さず、契約のヘッダーは customizer が共通の components から付ける。
  操作ごとに同じ注釈を書かず、契約のヘッダーを 1 か所で決めるためである。
  付け忘れは、契約では Spectral が、Controller と CommandHandler では ArchUnit が止める。
- Spectral に、GET と HEAD 以外の業務の operation が `Idempotency-Key` の必須のヘッダーを参照する規則を足し、違反の例を fixture に足す。
  キーを求めない operation（テナントの選択）には印の拡張（`x-idempotency-key: none`）を付け、OpenAPI の customizer と規則はその印で除外する。
  除く操作を Controller の 1 か所で示し、customizer と規則に `operationId` の一覧を持たせないためである。

### クライアント

- フロントエンドの mutation は、利用者の操作ごとにキーを採番して送る。
  キーは `apiFetch` で付けず、mutation の変数に入れる。
  `apiFetch` で付けると、TanStack Query の再試行で `mutationFn` が呼ばれるたびに新しいキーになり、同じ操作の再送と見なされないためである。
- ネットワークの失敗、5xx、408、429、処理中の 409 では、同じキーで自動で再試行する。
  RFC 9110 9.2.2 は、冪等と分かっている要求だけを自動で再試行してよいとしており、キーがその根拠になる。
  キーを送らない操作（テナントの選択）は、根拠がないので自動で再試行しない。
- 処理中の 409 の通知を `failureNotice` に足す。

## Consequences

### Positive

- 成功して応答を失った更新を再送しても、409 にならず、1 回目と同じ応答が返る。
- 付け忘れを Spectral が止める。操作ごとに、キーの要否を判断しなくてよい。
- キーの記録は業務の更新と同じトランザクションにあるので、記録だけが残る、業務だけが残る、という状態が起きない。

### Negative

- 書き込みの API を持つモジュールごとに、キーの表、権限、掃除のジョブが増える。
- 業務の操作ごとに、キーの `INSERT` と Result の保存の分だけ書き込みが増える。
- 処理中の 2 つ目の要求は、`lock_timeout` の間、接続を 1 本使って待つ。
- 利用者がエラーの通知を見て押し直すと、成功済みの操作に対する誤った 409 が残る。
- キーが効くのは、同じ利用者、同じテナント、同じキーで、24 時間のうちに届いた再送だけである。
- テナントの選択は、成功して応答を失うと、再送が 422 か 401 になる。
- Result と Command の形を変えるとき、24 時間の互換性を保つ負担が増える。
- draft 08 は RFC ではない。

### Neutral

- RFC になった時点で、構文と、ペイロードの不一致の状態コード（422）を見直す。
- テナントを選ぶ前の操作に冪等性が要るようになったら、別の判断をする。

## Alternatives Considered

### 選択肢1: ADR-013 のまま、回復困難な副作用の操作だけに要求する

- **Description**：決済、外部送信、重複作成の操作だけにキーを要求する。
- **Pros**：保存と掃除の実装が少ない。
- **Cons**：要否が操作ごとの判断になり、機械で検査できない。成功して応答を失った更新の再送が 409 になる問題が、対象外の操作に残る。

### 選択肢2: キーを共有のスキーマの 1 つの表に置く

- **Description**：すべてのモジュールのキーを `shared` の表に置く。
- **Pros**：表と掃除のジョブが 1 つで済む。
- **Cons**：業務の更新と同じトランザクションで書くには、すべてのモジュールのロールに共有のスキーマの権限を与える必要があり、モジュールのロールを分けた意味が薄れる。

### 選択肢3: HTTP の応答を保存し、Filter で返す

- **Description**：状態コードと本文を保存し、トランザクションの外の Filter で返し直す。
- **Pros**：業務のコードがキーを意識しない。
- **Cons**：業務の結果とキーの記録が別のトランザクションになる。ヘッダーを保存しないと `Location` が消える。

### 選択肢4: ペイロードの不一致に 422 を返す

- **Description**：draft 2.7 の SHOULD に従う。
- **Pros**：draft と同じになる。
- **Cons**：ADR-062 が 422 を業務規則の違反に使っており、状態コードの意味が混ざる。

## References

- [draft-ietf-httpapi-idempotency-key-header-08](https://www.ietf.org/archive/id/draft-ietf-httpapi-idempotency-key-header-08.txt)（2.1、2.2、2.3、2.4、2.5.2、2.6、2.7）
- [RFC 9110 9.2.2 Idempotent Methods](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2)
- [PostgreSQL: Index Uniqueness Checks](https://www.postgresql.org/docs/current/index-unique-checks.html)
- [ADR-013](ADR-013-standardize-http-api-contracts.md)
- [ADR-050](ADR-050-define-backend-class-roles-and-naming.md)
- [ADR-055](ADR-055-set-db-time-limits-per-connection.md)
- [ADR-058](ADR-058-use-path-absolute-relative-uri-for-problem-types.md)
- [ADR-062](ADR-062-map-business-exceptions-to-404-409-422.md)
- [ADR-079](ADR-079-resubmit-failed-event-publications-periodically-with-shedlock.md)
- [ADR-096](ADR-096-require-app-user-principal-for-audit-columns.md)
- [ADR-105](ADR-105-bind-tenant-to-request-and-event-context.md)
- [ADR-107](ADR-107-isolate-tenants-with-rls-set-per-transaction.md)
- [ADR-112](ADR-112-forbid-composite-primary-keys.md)
- [ADR-127](ADR-127-derive-problem-types-from-failure-reasons.md)
- [#310](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/310)、[#540](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/540)

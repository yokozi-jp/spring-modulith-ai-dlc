---
type: ADR
title: 'ADR-151: 参照業務機能を消し、DB とリスナーの検査をテスト専用の harness モジュールで続け、Liquibase の基準を一度だけ作り直す'
description: リポジトリを実案件のテンプレートにするため、参照業務機能（注文、決済、商品）を消す決定。業務のモジュールが無くなっても DB とリスナーの検査が対象を失わないよう、テストのコードにだけあるモジュール harness を置き、ModuleRoles を値にして本番とテストのモジュールを分ける。参照業務機能の changeset は消し、同じ作り直しで changeset の名前を UTC の日時の接頭辞に変え、タグを schema-v1 の 1 つにし、applied-changesets-check の例外を一度だけの一覧で認める。ADR-130 を置き換える。
tags: [adr, backend, database, liquibase, testing, harness, template]
---

# ADR-151: 参照業務機能を消し、DB とリスナーの検査をテスト専用の harness モジュールで続け、Liquibase の基準を一度だけ作り直す

## Status

Proposed

## Date

2026-12-08

## Context

`product`、`ordering`、`payment` の 3 つのモジュールは、AI harness を継続して検証する**参照業務機能**として置いた。
このリポジトリを実案件のテンプレートにするには、参照業務機能を消し、`tenancy`、`shared`、`platform`、`mail` だけを残す必要がある。

ところが、参照業務機能は検査の対象も兼ねていた。
3 つを消すと、本番のモジュールは `tenancy` だけになり、`tenancy` は RLS の外に表を置く（[ADR-107](ADR-107-isolate-tenants-with-rls-set-per-transaction.md)）。
テナントの RLS で分ける表を持つモジュールが無くなるので、次の処理を本物の表とロールで通すテストが無くなる。

- テナントの束縛が無いと業務のモジュールのトランザクションを始めない処理（`ModuleRoleTransactionManager`）と、RLS の方針。
- テナントごとに期限切れのキーを消す処理（`IdempotencyKeyPurge`）。
- リスナーのテナントの束縛（`TenantListenerAspect`）、全リスナーの冪等性のテスト（[ADR-129](ADR-129-check-all-listeners-for-idempotency-without-a-uniform-processed-message-table.md)）、イベント出版の再投入（[ADR-079](ADR-079-resubmit-failed-event-publications-periodically-with-shedlock.md)）。
- 外部システムの RestClient の circuit breaker、retry、観測（決済代行の Client が唯一の例だった）。

参照業務機能のコードと changeset だけを消した写しで backend の全体のテストを流すと、1,623 件のうち 34 件が失敗した。
ほかに、ArchUnit の 5 つの規則とイベントの契約のテストが、何も検査せずに通るようになった。

テスト専用のモジュールを足すには、`ModuleRoles` が障害だった。
`ModuleRoles.MODULES` は本番の定数で、jOOQ のスキーマと initdb のロールの一覧と一致することを `ModuleRolesTest` が確かめる（[ADR-094](ADR-094-switch-to-module-database-roles.md)）。
トランザクションマネージャーとキーの表を引く処理は、この定数と jOOQ の生成したカタログを直接読んでいた。
そのため、テストだけのモジュールを足すと、本番の一覧も変わってしまう。

この節と Decision の changeset の番号は、名前を日時に変える前の連番である。
Liquibase の changeset のうち 10 件は参照業務機能だけのもので、025 と 035 は参照業務機能の部分を含む。
`task applied-changesets-check` は、適用した changeset の書き換え、削除、rename を止め、上書きする手段を持たない（[DB マイグレーション規約](../database/migrations.md)）。
規約どおりに表とスキーマを消す changeset を足すと、012 と 018 から 020 が新しい DB のたびに `product_module`、`ordering_module`、`payment_module` へ GRANT する。
initdb はこの 3 つのロールを作り続けることになり、`ModuleRolesTest` と `ModulePrivilegeConventions` の「一覧と一致する」検査に、廃止したロールの例外が要る。
デプロイの記録が無いので、参照業務機能の表を持つ稼働中の DB は無いと推測した。

changeset のファイル名は `NNN-kebab-case.yaml` の連番で、並行するブランチが同じ番号を取ると、後から merge する側が番号を付け直す必要があった。
タグ changeset は `schema-v1` から `schema-v16` の 16 個あり、どれも稼働中の DB の状態を指さない。
基準を作り直すとすでにある DB はどれも作り直すので、同じ変更で名前とタグを変えても、二度目の作り直しは要らない。
そのため、Proposed の間に、名前を日時の接頭辞に変えることと、タグを 1 つにすることを Decision に足した。

[ADR-130](ADR-130-create-e2e-data-per-test-with-product-registration-api.md) は、E2E が各テストで自分のデータを作り、商品は本番の商品を登録する API で作ると決めた。
商品のモジュールを消すと、その API も無くなる。

## Decision

参照業務機能（`product`、`ordering`、`payment`）を、本番とテストのコード、jOOQ の生成物、changeset、設定、OpenAPI の契約、画面から消す。
DB とリスナーの検査は、テストのコードにだけあるモジュール `harness` で続ける。

- `harness` は `backend/src/test` の `com.example.demo.harness` に置き、本番のモジュールと同じ規則で動かす。
  トランザクションの名前からロール `harness_module` を引き、表はテナントの RLS で分ける。
  表は元帳（`t_ledger`）、元帳明細（`t_ledger_entry`）、その履歴（`h_ledger_entry`）、キーの表（`t_idempotency_key`）である。
  リスナー（`LedgerOpenedListener`）、参照の API（`GET /api/v1/ledgers`）、WireMock に向けた外部システムの Client（`HarnessGatewayClient`）を持つ。
- `harness` は、業務のモジュールを足した後も消さずに残す。
  `testkit` の共有の部品（`InfrastructureContainers`、`CommittedDatabaseTest`、`DatabaseTestTransactionManager`、`CleanGeneratedTablesExtension`、`testkit.idempotency` の `TableRows`）が harness のスキーマとロールを読む。
  リスナーの冪等性の検査の自己検査（`ListenerIdempotencyCheckerTest`）も、harness の表で規約に反するリスナーを動かして、検査が見逃さないことを確かめる。
  業務のモジュールは、検査の自己検査の対象にならず、いつ変わるか消えるかも決まっていないので、harness の代わりにしない。
- `harness` のスキーマ、ロール、changeset は、テストの DB にだけ作る。
  `InfrastructureContainers` が initdb のロールの手順でロールを作り、本番の changelog の後に `db/harness` の changelog を適用する。
  本番の jar、本番の changelog、jOOQ の生成物には入れず、jOOQ のクラスは手で書く。
  Bean は `@TestComponent` にし、`HarnessModule` を `@Import` したテストの文脈にだけ載せる。
- `ModuleRoles` を、モジュールごとの jOOQ のスキーマを持つ値にする。
  本番は `ModuleRoles.PRODUCTION`（`MODULES` と生成したカタログから作る）を Bean にし、トランザクションマネージャー、`JooqIdempotency`、`IdempotencyKeyPurge` はコンストラクタで受け取る。
  テストは `ModuleRoles.PRODUCTION.with(Harness.HARNESS)` を `@Primary` の Bean にする。
  `MODULES` は本番のモジュールの一覧のままにし、jOOQ のスキーマと initdb の一覧との一致の検査も変えない。
- Liquibase の基準を一度だけ作り直す。
  参照業務機能だけの changeset 10 件を消し、025 と 035 から参照業務機能の部分を除く。
  changeset のファイル名を、連番から作成した UTC の日時の接頭辞（`yyyyMMddHHmmss-kebab-case.yaml`）に変え、id もファイル名に合わせる。
  基準の changeset の日時は、2026-12-08T00:00:00Z に元の番号の分を足した値にする（例：`014-create-tenancy-tables` は `20261208001400-create-tenancy-tables`）。
  この日時は作成の日時ではなく、元の順序だけを表す。
  これから足す changeset は、作成した UTC の日時を名前にする。
  番号が 012 より前の changeset に、業務のスキーマの権限をアプリロールへ与えることを許していた `ChangesetPrivilegeRules` の例外は、番号が無くなり、その例外を要する changeset も消えるので除く。
  16 個のタグ changeset を消し、基準の最後の changeset の後に `schema-v1` のタグを 1 つだけ置く（`20261208003600-tag-schema-v1`）。
  消した changeset、名前を変えた changeset、書き換えた changeset は、`tooling/applied-changesets/baseline-reset.tsv` に、作り直す前の main での blob と組にして並べる。
  `task applied-changesets-check` は、merge base がその blob を持つ間だけ、その changeset の削除と書き換えを通す。
  `check.sh` は一覧の中身の sha256 を固定し、中身が違う一覧があれば、merge base が一覧を持つかに関わらず失敗する。
  `task applied-changesets-check` は、足した changeset の名前が merge base の最後の changeset より前に並ぶときも失敗し、一覧の行はこの検査を外さない。
  基準の日時の名前は `2` で始まり、作り直す前の連番の名前（`0` で始まる）より後に並ぶので、作り直しにこの検査の例外は要らない。
- E2E は、ADR-130 のとおり各テストが自分のデータを作り、共有するのはテナントと所属、Keycloak の利用者だけにする。
  テナントと所属は `task be-seed-tenancy` で入れる。
  商品を登録する API は、商品のモジュールと一緒に消す。

この ADR は ADR-130 を置き換える。

## Consequences

### Positive

- テンプレートを使う人は、参照業務機能のコードと 3 つの廃止したロールを持たずに始められる。
- RLS、ロールの切り替え、テナントの要否、テナントごとのキーの掃除、リスナーの冪等性とログのテナント、再投入、RestClient の耐障害性の検査が、本物の表とロールで動き続ける。
  手での 1 回の再投入で一時障害の出版が回復することも、harness のリスナーから本物の Client を呼んで確かめ続ける。
  参照業務機能を消した後の backend の全体のテストは 1,741 件がすべて通り、JaCoCo の下限は変えていない。
- `ModuleRolesTest` と `ModulePrivilegeConventions` は、例外なしにモジュールの一覧とロールの一致を確かめ続ける。
- 並行するブランチが changeset の番号を取り合わない。
  日時の重なりと暦にない日時は、`ChangesetLintTest`（M16）が止める。
- 一覧の行は blob で中身を指すので、作り直しが main に入った後は効かず、ほかの changeset の書き換えも通さない。
  一覧の中身も固定するので、一覧を消した後に行を足して戻しても、適用した changeset の書き換えは通らない。

### Negative

- `harness` は本番の規約をなぞるテストのコードで、保守の対象が増える。
  jOOQ のクラスを手で書くので、`harness` の changeset を変えたら、jOOQ のクラスも手で合わせる。
  ずれは、`SchemaInspectionTest` が jOOQ のクラスの表、カラム、型、NULL の可否をテストの DB の harness のスキーマと突き合わせて見つける。
- 本番のクラスにリスナーと `@Async` が無くなるので、それらを対象にする ArchUnit の 4 つの規則は、本番のクラスを 1 つも検査しない。
  `HarnessArchTest` が同じ規則を harness のモジュールのクラスで検査し、対象が無ければ失敗する。
  規則そのものは `archfixture` の fixture のテストも確かめ続け、最初の業務のモジュールを足すと本番のクラスの検査にも戻る。
- `@ApplicationModuleTest` でイベントの出版を確かめていたテスト（注文の確定）には、置き換えが無い。
- 発行側の状態が先に進んだ後に届いたイベントを処理せずに出版を完了にするテスト（取り消した注文の確定）にも、置き換えが無い。
  harness のリスナーは元帳の状態で処理を分けないので、その判定を足すと、テストのためだけの業務の規則を harness に書くことになる。
  リスナーが正常に終えた出版が完了になることは、ほかの harness のテストが確かめる。
  順序のテストは、最初の業務のモジュールのリスナーで書く（[Listener](../backend/class-roles/listener.md)の「順序のテスト」）。
- 作り直しの前に作った DB は、すべての changeset のファイル名と id が変わり、Liquibase が別の changeset とみなして適用し直して失敗するので、作り直す。
- ブランチを作った後に main へ新しい changeset が入ったら、merge の前に自分の changeset の日時を付け直す。
  付け直さないと、新しい DB と main で適用済みの DB で適用順が食い違う。
  `task applied-changesets-check` は流した時点の main と比べるので、検査の後に main へ入った changeset との順は、検査を流し直すまで確かめない。
- 基準の中の途中の状態（旧 `schema-v1` から `schema-v15`）へは、タグで切り戻せない。
- OpenAPI の契約から操作を消すので、この Pull Request には `api-breaking-approved` のラベルが要る（[ADR-052](ADR-052-commit-openapi-contract-and-check-generated-client.md)）。
- `task applied-changesets-check` に、一度だけの例外の一覧が残る。

### Neutral

- 作り直しが main に入った後は、`baseline-reset.tsv` を消してよい。
  消すときは、同じ変更で `check.sh` の固定した hash と一覧を読む処理、`test.sh` の作り直しのケースも消す。
  一覧の無い例外の処理は何も通さず、読む人に効く例外があると思わせるためである。
- 最初の業務のモジュールを足すときは、`MODULES`、initdb のロールの一覧、`database.gradle` のスキーマに名前を足す。
  形式検証のスキルのうち、集約の保存のモデルは、そのモジュールの Repository を写す対象に足す。

## Alternatives Considered

### 選択肢1: `product` を参照のモジュールとして残す

- **Description**：`ordering` と `payment` だけを消し、RLS の表、キーの表、Idempotency-Key のコマンドを持つ `product` を残す。
- **Pros**：テスト専用のモジュールも `ModuleRoles` の変更も要らない。
- **Cons**：テンプレートに参照業務機能のコードが残り、使う人が消す作業を負う。
  リスナーとイベントは残らず、リスナーの検査は対象を失うため採らない。

### 選択肢2: 3 つを消し、対象を失う検査を受け入れる

- **Description**：DB の RLS、テナントの要否、リスナーの冪等性、再投入のテストを、`tenancy` だけで書けるものに縮めるか消す。
- **Pros**：テストのコードが最も少ない。
- **Cons**：最初の業務のモジュールが入るまで、それらの仕組みを本物の表で確かめるテストが無い。
  検査が何も確かめずに通る状態を残すため採らない。

### 選択肢3: 規約どおり、表とスキーマを消す changeset を足す

- **Description**：適用した changeset を残し、`dropTable` と `DROP SCHEMA` の changeset と、表を作り直す rollback を足す。
- **Pros**：`task applied-changesets-check` の例外が要らない。
- **Cons**：initdb が廃止した 3 つのロールを作り続け、ロールの一致の検査に例外が要る。
  テンプレートを使う人も、参照業務機能の changeset の履歴と rollback を引き継ぐ。
  稼働中の DB が無いので checksum を保つ利点が無く、採らない。

### 選択肢4: `harness` を本番のモジュールの一覧と changelog に入れる

- **Description**：`harness` のスキーマとロールを本番の changelog と initdb に置き、`MODULES` に足す。
- **Pros**：`ModuleRoles` を値にする変更が要らず、jOOQ のクラスも生成できる。
- **Cons**：テストのための表とロールが本番の DB に入るため採らない。

### 選択肢5: changeset の連番と 16 個のタグを残す

- **Description**：参照業務機能の changeset だけを消し、残りの名前とタグは変えない。
- **Pros**：名前が短く、`baseline-reset.tsv` の行も 12 行で済む。
- **Cons**：並行するブランチの番号の衝突が残り、タグは稼働中の DB のどの状態も指さない。
  名前とタグを後で変えると、すでにある DB をもう一度作り直す必要があるため採らない。

## References

- [ADR-130: E2E のデータを各テストが作り、商品は本番の商品を登録する API で作る](ADR-130-create-e2e-data-per-test-with-product-registration-api.md)（この ADR が置き換える）
- [ADR-094: トランザクションの初めにモジュールの DB ロールへ切り替え、アプリロールを業務のスキーマから外す](ADR-094-switch-to-module-database-roles.md)
- [ADR-107: 業務テーブルを RLS でテナントごとに分け、テナントをロールと同じ SQL でトランザクションごとに設定する](ADR-107-isolate-tenants-with-rls-set-per-transaction.md)
- [ADR-129: 処理済みのメッセージの表を一律に置かず、すべてのリスナーの冪等性を全件の結合テストで確かめる](ADR-129-check-all-listeners-for-idempotency-without-a-uniform-processed-message-table.md)
- [ADR-079: 失敗したイベント出版を、ShedLock で 1 つのインスタンスに絞った定期のジョブで、リスナーごとの方針で再投入する](ADR-079-resubmit-failed-event-publications-periodically-with-shedlock.md)
- [ADR-052: OpenAPI 契約をリポジトリにコミットし、生成物と破壊的変更を CI で検査する](ADR-052-commit-openapi-contract-and-check-generated-client.md)
- [DB マイグレーション規約](../database/migrations.md)

---
type: Convention
title: DBマイグレーション規約
description: Liquibase changesetとスキーマタグの追加規約、表と列の論理名のコメントの書き方、マイグレーションの実行経路、CIでのrollback検証を定め、changesetやスキーマタグを追加する、または実行経路や検査方法を変更するときに読む。
tags: [convention, database, liquibase, migration]
---

# DBマイグレーション規約

アプリケーションは起動時にLiquibaseを実行せず、スキーマ変更はデプロイ前にGradleタスクで明示的に適用します。
スキーマタグはchangelogに`tagDatabase` changesetとして書き、現在のタグを`backend/gradle.properties`の`databaseSchemaTag`に記録します。
CIは使い捨てDBで適用、rollback、再適用を検証します。
この実行モデルと検証を採用した理由は[ADR-005](../adr/ADR-005-decouple-liquibase-from-app-startup.md)を参照してください。

## 実行モデル

アプリケーションは起動時にLiquibaseを実行しません。
`spring-boot-starter-liquibase`を実行時クラスパスから除外しているため、Spring Bootの自動構成（`LiquibaseAutoConfiguration`）が読み込まれず、起動時マイグレーションは起こりません。

スキーマ変更はアプリケーションのデプロイ前に、独立したジョブまたは作業者がGradleタスクを明示して適用します。
通常の`compileJava`、`test`、`bootJar`はLiquibaseとjOOQコード生成を起動せず、DBにも接続しません。
適用に使うコマンドは[DB操作コマンドの早見表](commands.md)にあります。

## スキーマタグ

**スキーマタグ**は、DBスキーマのある状態に付けた名前です。
デプロイやマイグレーションの区切りとなる、復旧の目印として使います。

このタグは、稼働中のDBへ`tag`コマンドを手で打って付けるのではなく、changelogファイルの中に`tagDatabase` changesetとして書いておきます。
changelogはGitでコードと一緒に版管理されるので、タグもコードと同じ履歴で追えます。
稼働DBの状態に手を入れて付けるのではなく、ファイルに書いて管理する方式なので、これを宣言的と呼びます（対義語は、コマンドを打って付ける命令的な方式です）。

現在のスキーマタグは`backend/gradle.properties`の`databaseSchemaTag`に記録し、`migrateDatabase`が同じタグを`updateToTag`へ自動的に渡します。

次のスキーマ版を追加するときは、スキーマ変更と独立したタグchangesetを、そのスキーマ変更のchangesetより後の日時の名前で追加します。
`tagDatabase`は他のChange Typeと同じchangesetへ入れません。
タグchangesetの追加と同じ変更で、`backend/gradle.properties`の`databaseSchemaTag`を更新します。
`validateCurrentSchemaTag`は、このタグがファイル名の順で最後のchangesetに一度だけ宣言されていることをDB接続前に検証します。

DBスキーマタグはDB変更の復旧点であり、アプリケーションのリリース番号ではありません。
DB変更のないアプリケーションリリースでは、新しいDBスキーマタグを作りません。
アプリケーションリリースはGitタグまたはコンテナイメージdigestで識別し、デプロイ履歴へ使用したDBスキーマタグを記録します。

命令的なGradleの`tag`タスクは誤操作を防ぐため失敗します。

## changesetのidとファイル名

changesetのファイルは、次の規則で作ります。
ファイル名の付け方を決めた理由は[ADR-152](../adr/ADR-152-name-liquibase-changesets-with-utc-timestamps.md)にあります。

- changesetの`id`は、ファイル名から拡張子を除いた値と同じにします。
  Liquibaseはid、author、ファイルのパスの組でchangesetを識別するため、適用した後にどれかを変えると、別のchangesetとみなして再び適用します。
- `author`は`system`にします。
  人やツールによってauthorが揺れると、同じ理由でchangesetの識別が変わるためです。
- 1ファイルには1つのchangesetだけを書きます。
  idをファイル名と同じにするため、1ファイルに2つ以上のchangesetを書くとidが重複します。
- ファイル名は`yyyyMMddHHmmss-kebab-case.yaml`とし、先頭の14桁は名前を付ける時点のUTCの日時（`date -u +%Y%m%d%H%M%S`）にします。
  `includeAll`はファイル名の順にchangesetを適用し、桁数をそろえた日時は文字列の順と時刻の順が一致します。
  並行するブランチは別々の日時を取るので、連番のように同じ番号を取り合いません。
  日時が重なったとき、暦にない日時のとき、今より1日を超えて後の日時のときは、`ChangesetLintTest`（M16）が失敗します。
- ブランチを作った後にmainへ新しいchangesetが入ったら、mergeの前に自分のchangesetの日時を、名前を付ける時点のUTCの日時（`date -u +%Y%m%d%H%M%S`）に付け直します。
  付け直さないと、新しいDBはファイル名の順に、mainで適用済みのDBはmergeの順にchangesetを適用し、2つの適用順が食い違います。
  足したchangesetの名前が比較の起点の最後のchangesetより前に並ぶと、`task applied-changesets-check`が失敗します。
  比較の起点は、手元ではブランチを切った点（最後に取得した`origin/main`とのmerge base）、Pull RequestのCIではCIを流した時点のmain、mainへのpushのCIでは1つ前のmainのcommit（`CHANGESETS_DIFF_BASE=HEAD^`）です。
  mainの保護は、mergeの前に最新のmainでCIを流し直すことを求めていません。
  そのため、2つのPull Requestが、互いが入る前のmainで通ったCIのままmergeされると、名前の順の食い違いはmergeの後のmainへのpushのCIで初めて見つかります。
  mainに入っていないchangesetは名前を変えてよく、mainに入った後は変えません（`task applied-changesets-check`）。

## 論理名のコメント

業務テーブルと、そのカラムの論理名（[PostgreSQLの命名規約](postgresql-naming.md#論理名のコメント)）は、changesetの`remarks`に書きます。
LiquibaseはPostgreSQLの`COMMENT ON TABLE`と`COMMENT ON COLUMN`を出します。

表と列を作るchangesetでは、`createTable`の`remarks`に表の論理名を、`createTable`と`addColumn`の各`column`の`remarks`に列の論理名を書きます。
この2つのrollbackは表と列を消すため、コメントのrollbackを別に書きません。

```yaml
- createTable:
    schemaName: <module>
    tableName: t_<表>
    remarks: <表の論理名>
    columns:
      - column:
          name: confirmed_at
          type: timestamptz
          remarks: 確定日時
```

適用済みのDBでLiquibaseのchecksumの検査が失敗するため、適用したchangesetは書き換えません。
`task applied-changesets-check`が書き換え、削除、renameを止め、例外は[一度だけの基準の作り直し](#一度だけの基準の作り直し)だけです。
すでにある表と列には、`setTableRemarks`と`setColumnRemarks`のchangesetを足します。
この2つには自動のrollbackがないため、`rollback`に空の`remarks`を書きます。
PostgreSQLは空の文字列のコメントを、コメントの削除として扱います。

```yaml
changes:
  - setColumnRemarks:
      schemaName: <module>
      tableName: t_<表>
      columnName: confirmed_at
      remarks: 確定日時
rollback:
  - setColumnRemarks:
      schemaName: <module>
      tableName: t_<表>
      columnName: confirmed_at
      remarks: ""
```

コメントを変えたchangesetでも、jOOQのコードを生成し直します（[jOOQコード生成物の管理](jooq-codegen.md)）。

## テーブルを足す、消すとき

テーブルを作る、または消すchangesetは、同じ変更で[保持期限と個人データの有無の一覧](table-retention-and-personal-data.md)の行を足すか消します。
`SchemaInspectionTest`が、DBのテーブルと一覧の行の食い違いを検出します。
作りかけのchangesetでは、スキーマタグがないとこのテストが失敗するため、`task test-dev`で確かめます。

## 一度だけの基準の作り直し

参照業務機能を消したとき、changelogの基準を一度だけ作り直しました（[ADR-151](../adr/ADR-151-remove-sample-features-and-reset-the-liquibase-baseline.md)）。
同じ変更で、changesetの名前を連番から日時の接頭辞に変え、16個のタグchangesetを消して、基準の最後に`schema-v1`のタグを1つだけ置きました。
基準のchangesetの日時は、2026-12-08T00:00:00Zに元の番号の分を足した値で、作成の日時ではなく元の順序だけを表します（例：`014-create-tenancy-tables`は`20261208001400-create-tenancy-tables`）。
作り直しは、作り直す前のmainのchangesetをすべて消すか、名前を変えるか、書き換えました。
`task applied-changesets-check`は、merge baseでの中身が`check.sh`の`reset_base`（作り直す前のmainのcommit）での中身と同じchangesetの変更だけを、書き換えと削除の検査から外します。
名前の順の検査は外しません。
基準の日時の名前は`2`で始まり、作り直す前の連番の名前（`0`で始まる）より後に並ぶので、作り直しはこの検査を例外なしに通ります。
作り直しがmainに入った後は、merge baseが作り直す前の中身を持たないので、例外は何も外しません。
例外の処理は`check.sh`の「ADR-151, #914 で消す」の印の間にあり、`test.sh`の同じ印の間のケースと一緒に[#914](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/914)で消します。
消すのは、何も外さない処理が残ると、効く例外があると読む人に思わせるためです。
作り直しの前に作ったDB（開発環境のボリューム）は、changesetのファイル名とidが変わり、Liquibaseが別のchangesetとみなして適用し直して失敗するので、`task compose-reset CONFIRM_RESET=yes`で作り直します。

## CIでの検証

バックエンドCIは使い捨てPostgreSQLに対して`verifyDatabaseMigrations`を実行します。
`update`で全changesetを適用し、`executeSql`と`rollbackToDate`で全changesetを戻し、`updateToTag`で再び適用します。
その後に`assertSchemaTagExists`で現在のスキーマタグを確認し、通常のマイグレーションとバックエンドテストを実行します。

Liquibaseの`updateTestingRollback`は使いません。
Liquibaseは切り戻しの順序を、`databasechangelog`の`dateexecuted`、`orderexecuted`の順に並べて決めます。
`dateexecuted`はPostgreSQLの`NOW()`で、前のchangesetより小さい値になると順序が逆になり、依存する表やスキーマを先に消して失敗します（[#756](https://github.com/yokozi-jp/spring-modulith-ai-dlc/issues/756)）。
`dateexecuted`が前より小さくなる原因は特定していません。WSLの時計が約30秒ごとに数ms戻ることは測りました。
`executeSql`が全changesetの`dateexecuted`を同じ値にそろえるため、切り戻しの順序は原因によらず`orderexecuted`だけで決まります。
`executeSql`と`rollbackToDate`は、`verifyDatabaseMigrations`の中でしか動きません。

この検証は、DBの履歴にある全changesetを戻します。使い捨てDBだけで実行します。
本番の切り戻し（`rollbackDatabase`）は同じ順序の決め方のままで、この変更の対象外です。

この検証により、rollback定義の不足とタグchangesetの追加漏れをPull Requestで検出します。
本番DBのデータ復元可能性までは保証しません。

## 参照資料

- Spring Boot Database Initialization: <https://docs.spring.io/spring-boot/how-to/data-initialization.html>
- Liquibase changeset: <https://docs.liquibase.com/concepts/changelogs/changeset.html>
- Liquibase `tagDatabase`: <https://docs.liquibase.com/reference-guide/change-types/tagDatabase>
- Liquibase `update-to-tag`: <https://docs.liquibase.com/commands/update/update-to-tag.html>
- Liquibase `update-testing-rollback`: <https://docs.liquibase.com/commands/update/update-testing-rollback.html>
- Liquibase `setColumnRemarks`: <https://docs.liquibase.com/reference-guide/change-types/setcolumnremarks>
- Liquibase `setTableRemarks`: <https://docs.liquibase.com/reference-guide/change-types/settableremarks>
- PostgreSQL `COMMENT`: <https://www.postgresql.org/docs/current/sql-comment.html>

---
type: Convention
title: クラスの役割：外部システムのインタフェース
description: メールの送信などの外部システムをドメインの語彙で表す domain.model のインタフェースの定義、置き場所と命名、必須の記述、依存、例、テスト、アンチパターン、作成時のチェックリストを定める。外部システムを呼ぶインタフェースを作るとき、メソッドを足すときに読む。
tags: [convention, backend, class-role]
---

# クラスの役割：外部システムのインタフェース

`<ExternalSystem>` は、メールの送信などの外部システムをドメインの語彙で表すインタフェースであり、`domain.model` に置く。
引数と戻り値は値オブジェクトにし、HTTP や製品の型を出さない。
実装は `infrastructure.client` の `<ExternalSystem>Client` が持ち、呼ぶのは、イベントを受けた Listener から呼ばれる `<UseCase>CommandHandler` だけである。
役割の決定理由は [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に示す。

## 定義

ユースケースが外部システムを呼ぶとき、通信の方式や製品の API に Application を依存させたくない。
**外部システムのインタフェース**（`<ExternalSystem>`）は、外部システムに頼む業務の操作をドメインの語彙で定める型である。
メールの例では、`MailSender` が宛先へメールを送り、送信の結果（`MailOutcome`）を返す。

インタフェースを Domain に置き、実装を Infrastructure に置くことで、依存は内向きに保たれる。
外部システムの呼び出しは、イベントを受けた Listener から呼ばれる `<UseCase>CommandHandler` が行い、画面から呼ばれる CommandHandler、[集約](aggregate.md)、[Domain Service](domain-service.md) は呼ばない。
画面から呼ばれる CommandHandler のトランザクションの中で呼ばない理由は、[CommandHandler](command-handler.md) と [ADR-050](../../adr/ADR-050-define-backend-class-roles-and-naming.md) に示す。

## 置き場所と命名

- `com.example.demo.<feature>.domain.model` に置く。
- 名前は外部システムの業務上の役割を表す名詞にする（`MailSender`）。
  製品名（`SesClient`）、`Port`、`Interface` の接尾辞、`I` の接頭辞を付けない。
- メソッドは業務の動詞にする（`send`）。
- 外部システムが返す識別子は、同じ `domain.model` の[値オブジェクト](value-object.md)にする（`MailMessageId`）。
- 業務上の拒否のように、例外でなく業務の状態に記録する応答があるときは、結果の値を返す（sealed interface の `MailOutcome`、[ADR-072](../../adr/ADR-072-fake-external-systems-with-wiremock.md)）。
- 実装は `infrastructure.client` の `<ExternalSystem>Client` にする（`MailSenderClient`）。

## 必須の記述

- `public interface` にする。
- 引数と戻り値は、値オブジェクトと Java の標準型にする。
- 副作用のある操作は、重複を防ぐ冪等性キーを引数に持ち、Javadoc にそう書く（テストの harness の `HarnessGateway.send(UUID key, int amount)`）。
  外部システムの API が冪等性キーを持たないときは、そのことと、二回呼んだときの結果を Javadoc に書く（`MailSender.send`）。
  冪等性キーの扱いは[順序保証と冪等性](../../integration/async-ordering-and-idempotency.md)に従う。
- インタフェースと各メソッドに Javadoc を書く。
- パッケージの `package-info.java` は集約と共有する。

## 依存してよい型、してはいけない型

- **依存してよい型**：`java.lang..`、`java.util..`、`java.math..`、`java.time..` の標準型、`org.jspecify..`、同じ `domain.model` の値オブジェクトと enum。
- **依存してはいけない型**：Spring の型（`RestClient`、`ResponseEntity`、`HttpStatusCode`）、Resilience4j の型、Jackson の型、外部システムの SDK の型、`application`、モジュールルートの型、集約。

## 最小の例と典型的な例

最小の例は、利用者へメールを送る `MailSender` である（`backend/src/main/java/com/example/demo/mail/domain/model/MailSender.java`）。
送信の結果の `MailOutcome` は、受付（`Sent`）と拒否（`Rejected`）の二つの record を持つ sealed interface で、`Sent` だけが送信のサービスの採番した `MailMessageId` を持つ。

```java
package com.example.demo.mail.domain.model;

/** 利用者へメールを送る外部システム。 */
public interface MailSender {

  /**
   * 1 人の宛先へ、プレーンテキストのメールを 1 通送り、業務の状態に記録する結果を返す。
   *
   * <p>送信の API に冪等キーがないため、同じ引数で 2 回呼ぶと 2 通届く。再投入で 2 通目を送らない扱いは、呼び出し元が決める。
   *
   * <p>同じ要求を送り直しても受け付けられない拒否は結果で返し、ほかの失敗は例外を投げて再投入でやり直せるようにする。分け方は docs/mail/sending.md の「結果と失敗の扱い」
   * に示す。
   */
  MailOutcome send(MailRecipient to, MailSubject subject, MailBody body);
}
```

典型的な例は、冪等性キーを引数に持つテストの harness の `HarnessGateway` と、実装の宣言である（`backend/src/test/java/com/example/demo/harness/domain/model/HarnessGateway.java`）。

```java
/** harness の外部システム。Client は HTTP で呼ぶ。 */
public interface HarnessGateway {

  /**
   * 冪等性キーを付けて値を送る。同じキーの要求は、外部システムが二重に処理しない。
   *
   * @param key 冪等性キー
   * @param amount 送る値
   * @return 業務の状態に記録する結果。一時障害と資格情報の不備は結果にせず、例外を投げる
   */
  SendOutcome send(UUID key, int amount);
}
```

```java
// com.example.demo.mail.infrastructure.client.MailSenderClient（宣言だけ）
@Component
class MailSenderClient implements MailSender {
  // SES v2 の SDK でメールを送り、応答を MailOutcome に変換する。
}
```

## 対応するテスト

インタフェース自体の専用のテストは作らない。
実装の `<ExternalSystem>Client` は、Spring を起動しない JUnit のテストで、JDK の `com.sun.net.httpserver.HttpServer` を空いているポートで起動して確かめる。

## アンチパターン

- 外部システムの API の形をそのまま写し、HTTP のリクエストや応答の型を引数と戻り値に使う。
  外部システムを替えると Domain と Application も変わる。
- 製品名でインタフェースを名付ける（`SesClient`）。
- 外部システムを集約や Domain Service から呼ぶ。
- 画面から呼ばれる CommandHandler から外部システムを呼ぶ。
  詳細は [CommandHandler](command-handler.md) のアンチパターンに示す。
- 副作用のある操作に冪等性キーを持たせない。
  ロールバックやイベント出版の再投入でもう一度呼ぶと、同じ操作が二回実行される。
- 実装を `infrastructure.client` 以外に置く、または `<ExternalSystem>Adapter` と名付ける。
- 接続先の URL やタイムアウトをインタフェースの引数で渡す。
  通信の設定は実装の `<ExternalSystem>Client` が持つ。

## 作成時のチェックリスト

- [ ] `domain.model` に置き、許可した型だけに依存する（一覧は [ArchUnit の規則](../architecture-tests.md)）。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.domainModelDependsOnlyOnAllowedTypes］
- [ ] `application` とモジュールルートの型に依存しない。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.dependenciesPointInward］
- [ ] 名前は外部システムの業務上の役割を表す名詞にし、メソッドは業務の動詞にする。［自分で点検］
- [ ] 引数と戻り値は値オブジェクトと Java の標準型にする。［自分で点検］
- [ ] 実装は `infrastructure.client` の `<ExternalSystem>Client` にする。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.externalSystemImplementationsAreClients］
- [ ] Domain の外の実装は `infrastructure` に置く。［ArchUnit で検査：PackageByFeatureOnionArchitectureTest.domainInterfacesAreImplementedInInfrastructure］
- [ ] 呼び出しは、イベントを受けた Listener から呼ばれる `<UseCase>CommandHandler` から行い、画面から呼ばれる CommandHandler、集約、Domain Service から呼ばない。［ArchUnit で検査：ClassRoleArchTest.externalSystemInterfacesAreUsedOnlyByCommandHandlersAndClients、ClassRoleArchTest.externalSystemCommandHandlersAreDependedOnlyByListeners］
- [ ] 副作用のある操作は冪等性キーを引数に持ち、Javadoc に書く。［自分で点検］
- [ ] インタフェースと各メソッドに Javadoc を書く。［自分で点検］
- [ ] `domain.model` のパッケージに `@NullMarked` の `package-info.java` がある。［Error Prone で検査：RequireExplicitNullMarking］

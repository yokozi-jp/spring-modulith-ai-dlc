---
type: ADR
title: 'ADR-145: パッケージを役割で分け、機能横断の設定を platform モジュールに集める'
description: ベースパッケージ直下の設定と error モジュールを platform モジュールへ移し、presentation を Controller、Request、Response、セキュリティの部品に分け、パッケージごとに置ける役割を ArchUnit で閉じる決定。
tags: [adr, backend, architecture, archunit, spring-modulith]
---

# ADR-145: パッケージを役割で分け、機能横断の設定を platform モジュールに集める

## Status

Proposed

## Date

2026-12-01

## Context

バックエンドのパッケージは [ADR-002](ADR-002-package-by-feature-onion-architecture.md) と [ADR-050](ADR-050-define-backend-class-roles-and-naming.md) で決めている。
機能を足すうちに、次の 3 か所に役割の違う型が混ざった。

- `com.example.demo` の直下に、起動クラスのほかに 13 のクラスがあった。セキュリティ、Web MVC、OpenAPI、観測の設定が同じパッケージに並んでいた。
- `presentation.web` には、Controller、Request、Response が同じパッケージに並んでいた。
- `tenancy.presentation.web` は 18 のクラスを持ち、Controller と DTO のほかに、Spring Security の Filter、セッション、OIDC のログインの部品を持っていた。layers.md が、Spring Security の拡張点を `presentation.web` に置くと決めていたためである。

ArchUnit の既存の規則は、「この役割の型はこのパッケージに置く」を検査していた。
逆向きの「このパッケージにはこの役割の型しか置かない」は検査していなかった。
そのため、役割名を持たない型を、どのパッケージにも置けた。

Spring Modulith は `com.example.demo` の直接のサブパッケージをアプリケーションモジュールとして扱う。
そのため、直下の設定をサブパッケージへ分けるには、モジュールを作る必要がある。
直下のクラスは、機能モジュールに依存していなかった。
直下に依存していたのは `error` モジュールだけで、`LocaleSupport` と `OpenApiConfig` を使っていた。

`domain.model` にも集約、値オブジェクト、Repository、外部システムのインタフェースが並ぶ。
Repository のインタフェースは集約のコレクションを表すドメインの語彙であり、DDD では集約と同じモジュールに置く。
各モジュールの `domain.model` は 12 個以下の型しか持たない。

## Decision

- 機能横断の設定を置く `platform` モジュールを作り、ベースパッケージ直下の 13 のクラスを用途ごとに `platform.security`、`platform.web`、`platform.observability` へ移す。直下には `DemoApplication` と `package-info` だけを置く。
- `error` モジュールを `platform.error` へ移す。API のエラー契約も機能横断の設定であり、`platform.web` と同じモジュールに置けば、モジュールの間の依存の宣言が要らない。
- `platform` は `@ApplicationModule(allowedDependencies = "shared :: *")` で、機能モジュールに依存しないことを宣言する。オニオンの層の所属検査からは、`shared` と同じく除く。
- `@Modulithic(sharedModules = {"shared", "platform"})` で、モジュール単位の統合テスト（`@ApplicationModuleTest`）でも `platform` を起動する。直下にあった API の版や Security の設定は、どのモジュールのテストでも起動していたため、移動の後も同じにする。以前は起動しなかった `error` の Bean（`ApiExceptionHandler` など）も、モジュールのテストで起動するようになる。`platform` は名前付きインタフェースを持たないので、暗黙の許可先に入っても、機能モジュールから `platform` の型は使えない。
- 機能モジュールの `presentation` を次のように分ける。
  - `presentation.web`：`<Aggregate>Controller`
  - `presentation.web.request`：`<UseCase>Request`
  - `presentation.web.response`：`<QueryResult>Response`
  - `presentation.security`：Spring Security の拡張点（Filter、`OAuth2UserService`、成功の handler、セッションの部品）と、Controller とセキュリティの規則が共に使う API のパスの定数（`<Feature>Paths`）
- `domain.model` と `application` は分けない。`domain.model` は集約が増えて読みにくくなったときに、集約ごとのサブパッケージを改めて検討する。
- 機能モジュールと `platform` に作れるパッケージを、ArchUnit の `classesResideInKnownPackages` で上の一覧に閉じる。サブパッケージは作れない。ベースパッケージの直下には `@SpringBootApplication` のクラスだけを置ける。
- モジュールの中のパッケージの依存の循環を、ArchUnit の `modulePackagesAreFreeOfCycles` で禁じる。`presentation.web` から `presentation.security` へは依存してよく、逆は禁じる。
- パッケージごとに置ける役割の名前を、ArchUnit の `packagesHoldOnlyTheirRoles` で閉じる。検査の対象は、トップレベルの型のうち public の型と Spring の Bean とする。package-private で Bean でない補助のクラスは、パッケージの外から見えないので名前を縛らない。
- `domain.model` の型は業務の言葉で名付けるため、許す名前ではなく、他の層の接尾辞を禁じる。`platform.error` は Problem Details の部品が役割名を持たないため、名前を縛らない。

これにより、[ADR-002](ADR-002-package-by-feature-onion-architecture.md) のパッケージ構成に `presentation` の分割と `platform` を足す。
[ADR-050](ADR-050-define-backend-class-roles-and-naming.md) の Request、Response、`error` の置き場所を改める。

## Consequences

### Positive

- パッケージの名前だけで、中の型の役割が分かる。
- 新しい機能が一覧にないパッケージを作るか、名前を縛るパッケージに規約にない名前の public の型や Bean を足すと、ArchUnit が失敗する。モジュールルート、`domain.service`、`platform.error` の名前は縛らず、`domain.model` と `presentation.security` は他の層の接尾辞と `*Helper`、`*Util` などの名前だけを禁じる。入れ子の型と `@Bean` メソッドの Bean も検査しない。
- ベースパッケージ直下が起動クラスだけになり、横断の設定を探す場所が `platform` の 4 つのサブパッケージに決まる。

### Negative

- tenancy の Controller が `presentation.security` の `TenantSession` を使うため、`TenantSession` を public にした。モジュールの外からの参照は、Spring Modulith がモジュールの内部の型として拒む。
- Controller が package-private なので、セキュリティの規則が使う API のパスを Controller に置けない。パスの定数は `presentation.security` の `TenancyPaths` に移し、`presentation.web` から `presentation.security` への一方向の依存にした。
- import が増え、移動したファイルのパスを指す docs とスキルを書き換えた。

### Neutral

- `shared` のパッケージの整理（`shared.persistence` に冪等キーの永続化が混ざっていること）は、使ってよい層の規則（[ADR-048](ADR-048-add-shared-module-for-jooq-common-code.md)）の見直しを伴うため、別に判断する。

## Alternatives Considered

### 選択肢1: 直下の設定を shared に入れる

- **Description**：直下の設定を `shared` のサブパッケージへ移す。
- **Pros**：新しいモジュールを作らない。
- **Cons**：`shared` は機能から使う部品の置き場で、使ってよい層を ArchUnit で制限している。設定を入れると、`shared` の意味が部品と設定の 2 つになる。

### 選択肢2: error を独立のモジュールのまま残す

- **Description**：`platform.web` を `@NamedInterface` で公開し、`error` から依存させる。
- **Pros**：`error.presentation.web` を前提にした規則と docs を書き換えない。
- **Cons**：同じ種類の横断の設定が 2 つのモジュールに分かれ、その間に公開の宣言が要る。

### 選択肢3: domain.model をパターンの種類で分ける

- **Description**：`domain.model.vo`、`domain.repository` のように、値オブジェクトや Repository を別のパッケージにする。
- **Pros**：パッケージの見た目が揃う。
- **Cons**：Repository と値オブジェクトは集約と同じドメインの語彙であり、種類で分けると集約を読むたびに複数のパッケージをまたぐ。

### 選択肢4: パッケージごとのファイル数に上限を置く

- **Description**：ArchUnit でパッケージの型の数を数え、上限を超えたら失敗にする。
- **Pros**：パッケージが膨らんだことに気づける。
- **Cons**：役割の混在を防げない。上限を超えた後の分け方も決まらない。

## References

- [ADR-002: package by feature とオニオンアーキテクチャ](ADR-002-package-by-feature-onion-architecture.md)
- [ADR-050: バックエンドのクラスの役割と命名を定める](ADR-050-define-backend-class-roles-and-naming.md)
- [バックエンドアーキテクチャ](../backend/architecture.md)
- [バックエンドのアーキテクチャテスト](../backend/architecture-tests.md)
- [Spring Modulith, Application Modules](https://docs.spring.io/spring-modulith/reference/fundamentals.html)

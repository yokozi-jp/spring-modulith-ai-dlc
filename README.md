<!-- markdownlint-disable-next-line MD041 -->
<div id="top"></div>

# spring-modulith-ai-dlc

## 目次

1. [プロジェクトについて](#プロジェクトについて)
2. [AI harnessの構成](#ai-harnessの構成)
3. [RGDD](#rgddreadme駆動-with-grill-driven-development)
4. [技術スタック](#技術スタック)
5. [ディレクトリ構成](#ディレクトリ構成)
6. [開発環境構築](#開発環境構築)
7. [開発コマンド](#開発コマンド)
8. [Lint・テスト](#lintテスト)
9. [設計判断の記録（ADR）](#設計判断の記録adr)
10. [ドキュメント管理（iwe / OKF）](#ドキュメント管理iwe--okf)

## プロジェクトについて

AI コーディングエージェントが安全に、生産的に働ける環境（**AI harness**）を整えることを主題にしたプロジェクトです。
業務コードを書く前に、エージェントの変更を機械的に検査する仕組みと、エージェントが従う規約の置き場を用意しています。

Spring Modulith は、その一部として選んだ道具です。
モジュール間の境界と依存をテストで検証できるため、エージェントが境界を越える変更を書いても、人のレビューより前に検出できます。
言語、フレームワーク、ツールは、同じ基準で「変更を機械的に検査できるか」を見て選んでいます。

業務のモジュールはまだありません。
残るのはテナントと利用者の `tenancy`、メールの `mail`、横断の `shared` と `platform` です。
業務のモジュールが無くても DB とリスナーの検査が対象を失わないよう、テストのコードにだけモジュール `harness` を置きます（[ADR-151](docs/adr/ADR-151-remove-sample-features-and-reset-the-liquibase-baseline.md)）。
最初の業務のモジュールも、同じ規約に従います。

## AI harnessの構成

harness は、変更が通る複数の関門と、規約の置き場で構成します。

- **構造の検査**：ArchUnit と Spring Modulith の検証テストで、モジュール境界と依存方向を検査します（[ADR-001](docs/adr/ADR-001-adopt-spring-modulith-modular-monolith.md)）。
  Spotless、PMD、SpotBugs、Error Prone、Oxlint、Knip が、書き方の規約と未使用コードを検査します。
- **契約の検査**：OpenAPI 契約をコミットし、Spectral、oasdiff、Orval の再生成で差分と破壊的変更を検査します（[ADR-052](docs/adr/ADR-052-commit-openapi-contract-and-check-generated-client.md)）。
- **Git フック（Lefthook）**：commit-msg で commitlint を実行します。
  pre-commit では betterleaks のシークレットスキャン、フロントエンドと API 契約の検査、hadolint、Docker ビルド検査、compose config、markdownlint、OKF 検査を実行します。
  pre-push では ADR 検査、betterleaks の履歴スキャン（現在のブランチから辿れる範囲）、バックエンドの lint、フロントエンドのテストとビルド、actionlint、zizmor を実行します。
- **CI（GitHub Actions）**：Backend CI、Frontend CI、E2E、Docker CI（hadolint）、Secret Scan、Static Analysis（Semgrep）、Trivy と dep-scan による脆弱性スキャン、DAST（OWASP ZAP）、OKF 検証、API Contract（破壊的変更の検出）を実行します。
  リリースは release-please、依存更新は Dependabot が担います。
- **steering と docs**：規約の正文は `docs/` に置き、`.kiro/steering/` は読む文書への案内だけを持ちます（[ADR-038](docs/adr/ADR-038-route-steering-to-docs-knowledge.md)）。
- **ADR**：設計判断は [ADR](#設計判断の記録adr) に残し、pre-push の `task adr-check` で記録漏れに注意喚起します。
- **Taskfile**：すべての検査とビルドを `task <タスク名>` で呼べる単一の入口にします（[ADR-010](docs/adr/ADR-010-adopt-task-as-project-task-runner.md)）。
  フック、CI、手元の実行が同じタスクを呼ぶため、結果が食い違いません。

各ゲートの対応は [Lint・テストのリファレンス](docs/tooling/lint-and-test.md) にまとめています。

## RGDD（README駆動 with Grill Driven Development）

エージェントが読む文書（README、`GLOSSARY.md`、ADR）をコードより先に置き、エージェントにそれらを読ませながら開発します。
README、`/grill-with-docs`、`/poteto-mode`、`/thermos`、`/create-verification-skill` の5つのフェーズで進め、各フェーズが前のフェーズの文書を読み、書き足すか、確かめて直します。
`/grill-with-docs` は [Matt Pocock のスキル](https://github.com/mattpocock/skills)、`/poteto-mode` は [pstack](https://github.com/cursor/plugins/tree/main/pstack)、`/thermos` は [thermos](https://github.com/cursor/plugins/tree/main/thermos) のスキルです。

手順は [RGDD の開発フロー](docs/agents/rgdd.md)、導入の判断は [ADR-084](docs/adr/ADR-084-adopt-rgdd-with-pstack-and-thermos.md) にあります。
clone したら、[スキルの取得元と更新](docs/agents/skill-sources.md)の「Kiro の権限の雛形を置く」に従い、Kiro の権限の雛形を置いてください。

## 技術スタック

| 分類             | 技術                       | バージョン | 用途                                           |
| ---------------- | -------------------------- | ---------- | ---------------------------------------------- |
| Backend          | Java (Amazon Corretto)     | 25         |                                                |
| Backend          | Spring Boot                | 4.2.0      | Web、Security（OIDC Client）、Session（JDBC）  |
| Backend          | Spring Modulith            | 2.2.0      | モジュール境界の検証                           |
| Backend          | jOOQ                       | 3.21.10    | スキーマから生成する型安全な SQL               |
| Backend          | Liquibase                  |            | DB マイグレーション                            |
| Backend          | ArchUnit                   | 1.5.1      | アーキテクチャテスト                           |
| Frontend         | React                      | 19.3.0     |                                                |
| Frontend         | TypeScript                 | 7.0.x      |                                                |
| Frontend         | TanStack Router            | 1.170.38   | ファイルベースルーティング                     |
| Frontend         | TanStack React Query       | 5.103.2    | server state                                   |
| Frontend         | TanStack React Form        | 1.33.5     | form state                                     |
| Frontend         | TanStack React Table       | 9.2.4      | テーブル                                       |
| Frontend         | Zod                        | 4.6.6      | スキーマ検証                                   |
| Frontend         | i18next                    | 26.4.2     | 多言語対応                                     |
| Frontend         | Orval                      | 8.36.0     | OpenAPI から API client と MSW handler を生成  |
| Frontend         | Tailwind CSS               | 4.3.3      | スタイリング                                   |
| Frontend         | VitePlus                   | 1.6.0      | ビルド、開発サーバー、Oxlint（`vp`）           |
| Frontend         | Vitest                     | 5.1.0      | 単体テスト                                     |
| Frontend         | MSW                        | 2.15.0     | API のモック                                   |
| Frontend         | Playwright                 | 1.63.0     | E2E テスト                                     |
| Frontend         | Node.js                    | 24.21.0    |                                                |
| Frontend         | pnpm                       | 11.21.0    |                                                |
| インフラとツール | PostgreSQL                 | 19         |                                                |
| インフラとツール | Keycloak                   | 26.8.2     | OIDC の認可サーバー                            |
| インフラとツール | Grafana OpenTelemetry LGTM | 0.41.1     | 可観測性データの集約                           |
| インフラとツール | OpenTelemetry Collector    | 0.166.0    | ログの属性の絞り込み                           |

ログ相関、PII、保持は[可観測性データの規約](docs/observability/conventions.md)、フロントエンドの構成は[フロントエンドアーキテクチャ](docs/frontend/architecture.md)を参照してください。
その他のパッケージのバージョンは `backend/build.gradle` と、`frontend/` の下の各 `package.json` と `frontend/pnpm-workspace.yaml` の `catalog:`、Task、betterleaks、iwe、Java、zizmor、Kiro CLI のバージョンは `mise.toml` を参照してください。

<p align="right">(<a href="#top">トップへ</a>)</p>

## ディレクトリ構成

```text
.
├── .agents/          # スキルの実体（skills-lock.json で版を固定）
├── .github/          # workflows、composite action、Issue と PR のテンプレート、ruleset、Dependabot
├── .kiro/            # Kiro の設定（agents、hooks、settings、skills、steering）
├── backend/          # Spring Boot アプリケーション
├── docker/           # Compose、initdb、Keycloak の realm、OpenTelemetry Collector の設定
├── docs/             # ドキュメント（iwe / OKF のナレッジグラフ。入口は docs/index.md）
├── frontend/         # Vite+ と pnpm の workspace（apps/web、packages/api、packages/ui）
├── infrastructure/   # フロントエンドの配信の CDK
├── openapi/          # コミット済みの OpenAPI 契約
├── taskfile/         # 領域ごとのタスク定義（入口は Taskfile.yml）
├── tooling/          # 検査の道具と、その自己検査（Task、Lefthook、CI が呼ぶ）
├── .env.example      # 環境変数のサンプル
├── AGENTS.md         # エージェント共通の設定
├── CONTRIBUTING.md   # 変更手順、ブランチ運用、コミット規約
├── GLOSSARY.md       # 用語集
└── SECURITY.md       # 脆弱性の非公開報告方法
```

<p align="right">(<a href="#top">トップへ</a>)</p>

## 開発環境構築

[開発環境構築ガイド](docs/local-env-setup/setup.md) を参照してください。
ローカル環境の初回の起動手順と各サービスのポートは [開発ワークフロー](docs/tooling/dev-workflow.md) を参照してください。

<p align="right">(<a href="#top">トップへ</a>)</p>

## 開発コマンド

ビルド、テスト、SBOM 生成などの各種コマンドは [`Taskfile.yml`](Taskfile.yml) と [`taskfile/`](taskfile/) にまとめています。

```bash
task <タスク名>
```

引数なしの`task`、`task help`、または`task --list`で、公開タスクの一覧を表示します。

日々の開発で使う入口タスクは次のとおりです。

- **`task dev`**：依存サービスを起動してバックエンドを起動（日々の開発の入口）。起動の前に、開発用のテナントと所属の足りない行を入れる。
- **`task check`**：素早いローカル確認（バックエンドの静的解析と、セッションに状態を残す SQL の検査）。
- **`task verify`**：push 前のバックエンド総合ゲート（静的解析、セッションに状態を残す SQL の検査、OpenAPI 契約検査と、使い捨てDBでのマイグレーション検証とテスト、CI と同じ内容）。
- **`task fe-dev`**：フロントエンドの開発サーバーを起動（`task dev`とは別のターミナルで実行する）。APIとOIDCを同一オリジンでproxyする。
- **`task fe-storybook`**：Storybookの開発サーバーを起動（バックエンドは不要）。
- **`task fe-verify`**：フロントエンドの静的解析、未使用コード検査、テスト、本番ビルド。
- **`task lint-duplicates`**：バックエンドとフロントエンドの手書きコードの重複検査。

初めて起動するときと、`frontend/`の下の`package.json`か`frontend/pnpm-lock.yaml`が変わったときは、`task fe-dev`と`task fe-storybook`の前に`task fe-install`でフロントエンドの依存をインストールします。

API の Controller や DTO を変えたときは `task api-gen` で OpenAPI 契約と Orval の生成物を再生成し、同じコミットに含めます（[API を変更する](docs/web-api/runbook-api-change.md)）。

初回の起動、Docker Compose の操作、場面ごとのコマンドの順序は [開発ワークフロー](docs/tooling/dev-workflow.md) を参照してください。

<p align="right">(<a href="#top">トップへ</a>)</p>

## Lint・テスト

静的解析、シークレットと脆弱性のスキャン、テストは、`task <タスク名>` で実行できます。
各タスクの内容と、Git フックと CI での自動実行の対応は [Lint・テストのリファレンス](docs/tooling/lint-and-test.md) にまとめています。

push 前に、変更した領域の入口タスクを実行します。

- **バックエンド**：`task verify`
- **フロントエンド**：`task fe-verify`
- **API 契約**：`task api-gen`（[API を変更する](docs/web-api/runbook-api-change.md)）
- **E2E**：`task e2e`（[E2E テストの方針と書き方](docs/e2e/testing-strategy.md)）
- **docs**：`task okf-check`（[docs 文書の作成と変更](docs/knowledge/documentation-authoring.md)）

<p align="right">(<a href="#top">トップへ</a>)</p>

## 設計判断の記録（ADR）

重要な設計とアーキテクチャ上の判断は、Architecture Decision Record（ADR）として [`docs/adr/`](docs/adr/) に残します。

- 運用ルールの正文は [`docs/adr/conventions.md`](docs/adr/conventions.md) です（ADR を作る基準と作らないもの、記録先、採番、ライフサイクル）。
- 書式は [`docs/adr/adr-template.md`](docs/adr/adr-template.md) に準拠します。
- ADR の一覧は [`docs/adr/index.md`](docs/adr/index.md) を参照してください。
  `docs/adr/` はワークフロー外と横断の判断を残す場所です。

push 前には `task adr-check` が pre-push で走り、判断が絡む変更（依存、セキュリティ、DB、インフラ、ワークフロー、およびテストと E2E と lint の fixture を除くフロントエンド）に `docs/adr/` の更新が伴わないとき注意喚起します。
既定は非ブロッキングで、該当しない場合は `ADR_ACK=1 git push` で抑制できます。

<p align="right">(<a href="#top">トップへ</a>)</p>

## ドキュメント管理（iwe / OKF）

`docs/` 配下のドキュメントは [iwe](https://github.com/iwe-org/iwe) で管理し、[Open Knowledge Format](https://github.com/GoogleCloudPlatform/open-knowledge-format)（OKF）v0.2 バンドルとして構成しています。
各ドキュメントはフロントマターに `type`、`title`、`description`、`tags` を持ち、相互リンクでナレッジグラフを形成します。
これにより、ドキュメントの種別や関係を機械的に検索、検証でき、AI エージェントからも構造化された知識として参照できます。

- iwe は Markdown をナレッジグラフとして扱う CLI、LSP サーバー、MCP サーバーです。
  導入は [開発環境構築](docs/local-env-setup/setup.md) を参照してください。
- `task okf-check` が、OKF 適合、リンク切れ、孤立文書、steering と docs の境界を検証します（[Lint・テストのリファレンス](docs/tooling/lint-and-test.md)）。
- 検証スキーマは `docs/.iwe/schemas/` に置き、`docs/index.md` を目次の起点としています。
  各領域の `docs/<領域>/index.md` は、どの文書をいつ読むかを示す入口です。
- AI エージェント向けの作成規約は [`.kiro/steering/documentation-authoring.md`](.kiro/steering/documentation-authoring.md)、docs の読み方は [`.kiro/steering/docs-navigation.md`](.kiro/steering/docs-navigation.md) にあります。
  この構成を採用した判断は [ADR-036](docs/adr/ADR-036-adopt-okf-for-docs-knowledge-bundle.md) と [ADR-038](docs/adr/ADR-038-route-steering-to-docs-knowledge.md) に記録しています。

<p align="right">(<a href="#top">トップへ</a>)</p>

## コントリビューションとリリース

変更手順、ブランチ運用、コミット規約は [`CONTRIBUTING.md`](CONTRIBUTING.md) を参照してください。

`main` の保護設定は [`docs/repository/branch-protection.md`](docs/repository/branch-protection.md)、版採番、CHANGELOG、タグの作成手順は [`docs/repository/release-management.md`](docs/repository/release-management.md) に定義しています。

リリース設定と版ファイルの一致は次のコマンドで確認できます。

```bash
task release-check
```

脆弱性の非公開報告方法は [`SECURITY.md`](SECURITY.md) を参照してください。

<p align="right">(<a href="#top">トップへ</a>)</p>

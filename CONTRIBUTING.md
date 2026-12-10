# コントリビューションガイド

## 開発コマンド

このリポジトリは Make ではなく [Task](https://taskfile.dev/) を共通入口に使う。

利用できるタスクは次のコマンドで確認する。

```bash
task --list
```

ツールの導入は[開発環境構築ガイド](docs/local-env-setup/setup.md)、初回の起動と日常の検査は[開発ワークフロー](docs/tooling/dev-workflow.md)に従う。
各検査の内容は[Lintとテストのリファレンス](docs/tooling/lint-and-test.md)を参照する。

## ブランチ運用

長期ブランチは `main` だけとし、短命な作業ブランチから Pull Request を作る。

作業開始前に `main` を更新し、変更種別が分かる名前を付ける。

```text
feat/<short-description>
fix/<short-description>
docs/<short-description>
chore/<short-description>
```

`main` へ直接 push せず、force push とブランチ履歴の不要な書き換えを避ける。

Pull Request は squash merge し、そのタイトルを `main` に残る Conventional Commit メッセージとして扱う。

GitHub 側の設定値と必須チェックは [`docs/repository/branch-protection.md`](docs/repository/branch-protection.md) に定義する。

## コミット規約

コミットと Pull Request のタイトルは Conventional Commits に従い、commitlint が検査する。
type、subject の書き方、破壊的変更の書き方は [コミットメッセージの規約](docs/repository/commit-messages.md) に従う。

squash merge 時のメッセージを手作業で別形式へ変えない。

## Pull Request

Pull Request の本文は [Pull Request テンプレート](.github/PULL_REQUEST_TEMPLATE.md) の各節を埋める。

Ready for review にする前に、[開発ワークフロー](docs/tooling/dev-workflow.md)の「pushする前」の検査を実行する。

重要な設計判断を含む変更では、実装と同じ Pull Request に Proposed 状態の ADR を追加する。

必須チェックを通してから merge する。承認と会話の解決は要求しない。人が必ず読む Pull Request は [Draftからマージまで](docs/pull-request/review-request-and-merge.md) に従う。

## リリース

release-please が `main` の Conventional Commits から Release Pull Request を更新する。

通常の変更で `CHANGELOG.md`、`.release-please-manifest.json`、`backend/build.gradle` の版番号を手作業で更新しない。

Release Pull Request で次版と CHANGELOG を確認し、その Pull Request を merge すると `v<version>` タグと GitHub Release が作られる。

release-please は成果物の公開と本番デプロイを行わない。

## セキュリティ

脆弱性の詳細を公開 Issue や Pull Request に書かない。

報告方法は [`SECURITY.md`](SECURITY.md) に従う。
